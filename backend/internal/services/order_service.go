package services

import (
	"context"
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrOutOfStock        = errors.New("out of stock")
	ErrProductNotFound   = errors.New("product not found")
	ErrOrderNotFound     = errors.New("order not found")
	ErrInvalidTransition = errors.New("invalid order status transition")
	ErrInvalidOrder      = errors.New("invalid order")
)

type OrderService struct {
	pool *pgxpool.Pool
}

type CreateOrderInput struct {
	IdempotencyKey  string
	CustomerName    string
	CustomerEmail   string
	ShippingAddress string
	Items           []CreateOrderItemInput
}

type CreateOrderItemInput struct {
	ProductID int
	Quantity  int
}

type OrderItem struct {
	ProductID   int     `json:"product_id"`
	ProductName string  `json:"product_name"`
	Quantity    int     `json:"quantity"`
	UnitPrice   float64 `json:"unit_price"`
}

type Order struct {
	ID              int         `json:"id"`
	IdempotencyKey  string      `json:"idempotency_key"`
	CustomerName    string      `json:"customer_name"`
	CustomerEmail   string      `json:"customer_email"`
	ShippingAddress string      `json:"shipping_address"`
	TotalAmount     float64     `json:"total_amount"`
	Status          string      `json:"status"`
	CreatedAt       time.Time   `json:"created_at"`
	Items           []OrderItem `json:"items"`
}

func NewOrderService(pool *pgxpool.Pool) *OrderService {
	return &OrderService{pool: pool}
}

func (service *OrderService) CreateOrder(
	ctx context.Context,
	input CreateOrderInput,
) (Order, bool, error) {
	if strings.TrimSpace(input.IdempotencyKey) == "" ||
		len(input.IdempotencyKey) > 100 {
		return Order{}, false, ErrInvalidOrder
	}

	tx, err := service.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return Order{}, false, fmt.Errorf("begin create order transaction: %w", err)
	}
	defer tx.Rollback(context.Background())

	existingOrder, err := getOrderByIdempotencyKey(ctx, tx, input.IdempotencyKey)
	if err == nil {
		if err := tx.Commit(ctx); err != nil {
			return Order{}, false, fmt.Errorf("commit idempotency lookup: %w", err)
		}
		return existingOrder, false, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return Order{}, false, fmt.Errorf("check order idempotency key: %w", err)
	}

	if _, err := tx.Exec(
		ctx,
		`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`,
		input.IdempotencyKey,
	); err != nil {
		return Order{}, false, fmt.Errorf("lock order idempotency key: %w", err)
	}

	existingOrder, err = getOrderByIdempotencyKey(ctx, tx, input.IdempotencyKey)
	if err == nil {
		if err := tx.Commit(ctx); err != nil {
			return Order{}, false, fmt.Errorf("commit idempotency lookup: %w", err)
		}
		return existingOrder, false, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return Order{}, false, fmt.Errorf("recheck order idempotency key: %w", err)
	}

	if strings.TrimSpace(input.CustomerName) == "" ||
		strings.TrimSpace(input.CustomerEmail) == "" ||
		strings.TrimSpace(input.ShippingAddress) == "" ||
		len(input.Items) == 0 {
		return Order{}, false, ErrInvalidOrder
	}
	quantities := make(map[int]int, len(input.Items))
	for _, item := range input.Items {
		if item.ProductID <= 0 || item.Quantity <= 0 {
			return Order{}, false, ErrInvalidOrder
		}
		quantities[item.ProductID] += item.Quantity
	}
	productIDs := make([]int, 0, len(quantities))
	for productID := range quantities {
		productIDs = append(productIDs, productID)
	}
	sort.Ints(productIDs)

	type lockedProduct struct {
		price    float64
		quantity int
	}
	lockedProducts := make([]lockedProduct, 0, len(productIDs))
	var totalAmount float64
	for _, productID := range productIDs {
		var availableStock int
		err := tx.QueryRow(
			ctx,
			`SELECT available_stock FROM inventory WHERE product_id = $1 FOR UPDATE`,
			productID,
		).Scan(&availableStock)
		if errors.Is(err, pgx.ErrNoRows) {
			return Order{}, false, fmt.Errorf("%w: %d", ErrProductNotFound, productID)
		}
		if err != nil {
			return Order{}, false, fmt.Errorf("lock inventory for product %d: %w", productID, err)
		}

		quantity := quantities[productID]
		if availableStock < quantity {
			return Order{}, false, fmt.Errorf("%w: product %d", ErrOutOfStock, productID)
		}

		var price float64
		if err := tx.QueryRow(
			ctx,
			`SELECT price FROM products WHERE id = $1`,
			productID,
		).Scan(&price); err != nil {
			return Order{}, false, fmt.Errorf("load product %d: %w", productID, err)
		}
		if _, err := tx.Exec(
			ctx,
			`UPDATE inventory SET available_stock = available_stock - $1, updated_at = NOW() WHERE product_id = $2`,
			quantity,
			productID,
		); err != nil {
			return Order{}, false, fmt.Errorf("deduct inventory for product %d: %w", productID, err)
		}
		if _, err := tx.Exec(
			ctx,
			`INSERT INTO inventory_audit_logs (product_id, change_amount, reason) VALUES ($1, $2, $3)`,
			productID,
			-quantity,
			"ORDER_CREATED",
		); err != nil {
			return Order{}, false, fmt.Errorf("audit inventory for product %d: %w", productID, err)
		}

		lockedProducts = append(lockedProducts, lockedProduct{
			price:    price,
			quantity: quantity,
		})
		totalAmount += price * float64(quantity)
	}

	var orderID int
	if err := tx.QueryRow(
		ctx,
		`INSERT INTO orders (idempotency_key, customer_name, customer_email, shipping_address, total_amount)
		 VALUES ($1, $2, $3, $4, $5)
		 RETURNING id`,
		input.IdempotencyKey,
		input.CustomerName,
		input.CustomerEmail,
		input.ShippingAddress,
		totalAmount,
	).Scan(&orderID); err != nil {
		var pgError *pgconn.PgError
		if errors.As(err, &pgError) && pgError.Code == "23505" {
			_ = tx.Rollback(ctx)
			return service.loadDuplicateOrder(ctx, input.IdempotencyKey)
		}
		return Order{}, false, fmt.Errorf("insert order: %w", err)
	}

	for index, productID := range productIDs {
		product := lockedProducts[index]
		if _, err := tx.Exec(
			ctx,
			`INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES ($1, $2, $3, $4)`,
			orderID,
			productID,
			product.quantity,
			product.price,
		); err != nil {
			return Order{}, false, fmt.Errorf("insert order item for product %d: %w", productID, err)
		}
	}

	order, err := getOrderByID(ctx, tx, orderID)
	if err != nil {
		return Order{}, false, fmt.Errorf("load created order: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return Order{}, false, fmt.Errorf("commit create order transaction: %w", err)
	}

	return order, true, nil
}

func (service *OrderService) loadDuplicateOrder(
	ctx context.Context,
	idempotencyKey string,
) (Order, bool, error) {
	order, err := service.GetOrderByIdempotencyKey(ctx, idempotencyKey)
	if err != nil {
		return Order{}, false, fmt.Errorf("load existing idempotent order: %w", err)
	}
	return order, false, nil
}

func (service *OrderService) GetOrderByIdempotencyKey(
	ctx context.Context,
	idempotencyKey string,
) (Order, error) {
	return getOrderByIdempotencyKey(ctx, service.pool, idempotencyKey)
}

func (service *OrderService) ListOrders(ctx context.Context) ([]Order, error) {
	rows, err := service.pool.Query(
		ctx,
		`SELECT id, idempotency_key, customer_name, customer_email, shipping_address,
		        total_amount, status, created_at
		 FROM orders
		 ORDER BY created_at DESC, id DESC`,
	)
	if err != nil {
		return nil, fmt.Errorf("list orders: %w", err)
	}
	defer rows.Close()

	orders := make([]Order, 0)
	for rows.Next() {
		var order Order
		if err := rows.Scan(
			&order.ID,
			&order.IdempotencyKey,
			&order.CustomerName,
			&order.CustomerEmail,
			&order.ShippingAddress,
			&order.TotalAmount,
			&order.Status,
			&order.CreatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan order: %w", err)
		}
		orders = append(orders, order)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate orders: %w", err)
	}

	for index := range orders {
		orders[index].Items, err = getOrderItems(ctx, service.pool, orders[index].ID)
		if err != nil {
			return nil, fmt.Errorf("load items for order %d: %w", orders[index].ID, err)
		}
	}
	return orders, nil
}

func (service *OrderService) UpdateOrderStatus(
	ctx context.Context,
	orderID int,
	newStatus string,
) (Order, error) {
	newStatus = strings.ToUpper(strings.TrimSpace(newStatus))
	if !isValidOrderStatus(newStatus) {
		return Order{}, ErrInvalidTransition
	}

	tx, err := service.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return Order{}, fmt.Errorf("begin update order transaction: %w", err)
	}
	defer tx.Rollback(context.Background())

	var currentStatus string
	if err := tx.QueryRow(
		ctx,
		`SELECT status FROM orders WHERE id = $1 FOR UPDATE`,
		orderID,
	).Scan(&currentStatus); errors.Is(err, pgx.ErrNoRows) {
		return Order{}, ErrOrderNotFound
	} else if err != nil {
		return Order{}, fmt.Errorf("load order status: %w", err)
	}
	if !isAllowedTransition(currentStatus, newStatus) {
		return Order{}, ErrInvalidTransition
	}

	if newStatus == "CANCELLED" {
		rows, err := tx.Query(
			ctx,
			`SELECT product_id, quantity FROM order_items WHERE order_id = $1 ORDER BY product_id`,
			orderID,
		)
		if err != nil {
			return Order{}, fmt.Errorf("load cancelled order items: %w", err)
		}
		type itemQuantity struct {
			productID int
			quantity  int
		}
		items := make([]itemQuantity, 0)
		for rows.Next() {
			var item itemQuantity
			if err := rows.Scan(&item.productID, &item.quantity); err != nil {
				rows.Close()
				return Order{}, fmt.Errorf("scan cancelled order item: %w", err)
			}
			items = append(items, item)
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			return Order{}, fmt.Errorf("iterate cancelled order items: %w", err)
		}
		rows.Close()

		for _, item := range items {
			if _, err := tx.Exec(
				ctx,
				`UPDATE inventory SET available_stock = available_stock + $1, updated_at = NOW() WHERE product_id = $2`,
				item.quantity,
				item.productID,
			); err != nil {
				return Order{}, fmt.Errorf("restore inventory for product %d: %w", item.productID, err)
			}
			if _, err := tx.Exec(
				ctx,
				`INSERT INTO inventory_audit_logs (product_id, change_amount, reason) VALUES ($1, $2, $3)`,
				item.productID,
				item.quantity,
				fmt.Sprintf("ORDER_%d_CANCELLED", orderID),
			); err != nil {
				return Order{}, fmt.Errorf("audit restored inventory for product %d: %w", item.productID, err)
			}
		}
	}

	if _, err := tx.Exec(ctx, `UPDATE orders SET status = $1 WHERE id = $2`, newStatus, orderID); err != nil {
		return Order{}, fmt.Errorf("update order status: %w", err)
	}
	order, err := getOrderByID(ctx, tx, orderID)
	if err != nil {
		return Order{}, fmt.Errorf("load updated order: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return Order{}, fmt.Errorf("commit order status transaction: %w", err)
	}
	return order, nil
}

func getOrderByIdempotencyKey(
	ctx context.Context,
	queryer interface {
		QueryRow(context.Context, string, ...any) pgx.Row
		Query(context.Context, string, ...any) (pgx.Rows, error)
	},
	key string,
) (Order, error) {
	var orderID int
	if err := queryer.QueryRow(
		ctx,
		`SELECT id FROM orders WHERE idempotency_key = $1`,
		key,
	).Scan(&orderID); err != nil {
		return Order{}, err
	}
	return getOrderByID(ctx, queryer, orderID)
}

func getOrderByID(
	ctx context.Context,
	queryer interface {
		QueryRow(context.Context, string, ...any) pgx.Row
		Query(context.Context, string, ...any) (pgx.Rows, error)
	},
	orderID int,
) (Order, error) {
	var order Order
	if err := queryer.QueryRow(
		ctx,
		`SELECT id, idempotency_key, customer_name, customer_email, shipping_address,
		        total_amount, status, created_at
		 FROM orders WHERE id = $1`,
		orderID,
	).Scan(
		&order.ID,
		&order.IdempotencyKey,
		&order.CustomerName,
		&order.CustomerEmail,
		&order.ShippingAddress,
		&order.TotalAmount,
		&order.Status,
		&order.CreatedAt,
	); err != nil {
		return Order{}, err
	}
	items, err := getOrderItems(ctx, queryer, orderID)
	if err != nil {
		return Order{}, err
	}
	order.Items = items
	return order, nil
}

func getOrderItems(
	ctx context.Context,
	queryer interface {
		QueryRow(context.Context, string, ...any) pgx.Row
		Query(context.Context, string, ...any) (pgx.Rows, error)
	},
	orderID int,
) ([]OrderItem, error) {
	rows, err := queryer.Query(
		ctx,
		`SELECT oi.product_id, p.name, oi.quantity, oi.unit_price
		 FROM order_items AS oi
		 JOIN products AS p ON p.id = oi.product_id
		 WHERE oi.order_id = $1
		 ORDER BY oi.id`,
		orderID,
	)
	if err != nil {
		return nil, fmt.Errorf("query order items: %w", err)
	}
	defer rows.Close()

	items := make([]OrderItem, 0)
	for rows.Next() {
		var item OrderItem
		if err := rows.Scan(&item.ProductID, &item.ProductName, &item.Quantity, &item.UnitPrice); err != nil {
			return nil, fmt.Errorf("scan order item: %w", err)
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate order items: %w", err)
	}
	return items, nil
}

func isValidOrderStatus(status string) bool {
	switch status {
	case "PENDING", "PAID", "PACKED", "SHIPPED", "DELIVERED", "CANCELLED":
		return true
	default:
		return false
	}
}

func isAllowedTransition(current, next string) bool {
	if next == "CANCELLED" {
		return current != "DELIVERED" && current != "CANCELLED"
	}
	switch current {
	case "PENDING":
		return next == "PAID"
	case "PAID":
		return next == "PACKED"
	case "PACKED":
		return next == "SHIPPED"
	case "SHIPPED":
		return next == "DELIVERED"
	default:
		return false
	}
}
