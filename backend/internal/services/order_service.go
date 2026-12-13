package services

import (
	"context"
	"errors"
	"fmt"
	"math"
	"sort"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrOutOfStock          = errors.New("out of stock")
	ErrProductNotFound     = errors.New("product not found")
	ErrOrderNotFound       = errors.New("order not found")
	ErrInvalidTransition   = errors.New("invalid order status transition")
	ErrInvalidBundle       = errors.New("each bundle needs three different products with sufficient cart quantities")
	ErrInvalidOrder        = errors.New("invalid order")
	ErrOrderNotCancellable = errors.New("order cannot be cancelled")
	ErrMockOrderTotal      = errors.New("mock checkout total does not match the order")
)

const (
	freeShippingThresholdPaise = 49_900
	standardShippingFeePaise   = 4_900
)

func shippingFeePaise(subtotal int64) int64 {
	if subtotal == 0 || subtotal >= freeShippingThresholdPaise {
		return 0
	}
	return standardShippingFeePaise
}

type OrderService struct {
	pool   *pgxpool.Pool
	broker *EventBroker
}

type CreateOrderInput struct {
	IdempotencyKey   string
	ReservationID    string
	ReservationIDs   []string
	CouponCode       string
	CustomerName     string
	CustomerEmail    string
	ShippingAddress  string
	PaymentMethod    string
	MockPayment      *MockOrderPayment
	DeliveryETA      string
	Items            []CreateOrderItemInput
	BundleProductIDs [][]int
}

type MockOrderPayment struct {
	OrderID   string
	PaymentID string
	Amount    int64
}

type CreateOrderItemInput struct {
	ProductID int
	Quantity  int
}

type OrderItem struct {
	ProductID   int     `json:"product_id"`
	ProductName string  `json:"product_name"`
	SKU         string  `json:"sku"`
	ImageURL    string  `json:"image_url"`
	Quantity    int     `json:"quantity"`
	UnitPrice   float64 `json:"unit_price"`
}

type Order struct {
	ID                int         `json:"id"`
	IdempotencyKey    string      `json:"idempotency_key,omitempty"`
	CustomerName      string      `json:"customer_name"`
	CustomerEmail     string      `json:"customer_email"`
	ShippingAddress   string      `json:"shipping_address"`
	TotalAmount       float64     `json:"total_amount"`
	ShippingFee       float64     `json:"shipping_fee"`
	CouponCode        string      `json:"coupon_code,omitempty"`
	DiscountAmount    float64     `json:"discount_amount"`
	Status            string      `json:"status"`
	CreatedAt         time.Time   `json:"created_at"`
	Items             []OrderItem `json:"items"`
	RazorpayPaymentID string      `json:"razorpay_payment_id,omitempty"`
	RazorpayOrderID   string      `json:"razorpay_order_id,omitempty"`
	PaymentMethod     string      `json:"payment_method"`
	DeliveryETA       string      `json:"delivery_eta,omitempty"`
}

func NewOrderService(pool *pgxpool.Pool, brokers ...*EventBroker) *OrderService {
	service := &OrderService{pool: pool}
	if len(brokers) > 0 {
		service.broker = brokers[0]
	}
	return service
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
		if item.ProductID <= 0 || item.Quantity <= 0 || item.Quantity > math.MaxInt32-quantities[item.ProductID] {
			return Order{}, false, ErrInvalidOrder
		}
		quantities[item.ProductID] += item.Quantity
	}
	if err := validateBundleProducts(input.BundleProductIDs, quantities); err != nil {
		return Order{}, false, err
	}
	productIDs := sortedProductIDs(quantities)

	reservationIDs := append([]string(nil), input.ReservationIDs...)
	if input.ReservationID != "" {
		if len(reservationIDs) != 0 {
			return Order{}, false, ErrInvalidReservation
		}
		reservationIDs = append(reservationIDs, input.ReservationID)
	}
	reservationsByProduct := make(map[int][]string)
	if len(reservationIDs) != 0 {
		sort.Strings(reservationIDs)
		reservedQuantities := make(map[int]int, len(reservationIDs))
		for index, reservationID := range reservationIDs {
			if strings.TrimSpace(reservationID) == "" || index > 0 && reservationID == reservationIDs[index-1] {
				return Order{}, false, ErrInvalidReservation
			}
		}
		rows, err := tx.Query(ctx,
			`SELECT id::text, product_id, quantity, status, expires_at > NOW()
			 FROM stock_reservations
			 WHERE id::text = ANY($1::text[])
			 ORDER BY product_id, id
			 FOR UPDATE`, reservationIDs,
		)
		if err != nil {
			return Order{}, false, fmt.Errorf("lock stock reservations: %w", err)
		}
		foundReservations := 0
		for rows.Next() {
			var reservationID string
			var productID, quantity int
			var status string
			var isUnexpired bool
			if err := rows.Scan(&reservationID, &productID, &quantity, &status, &isUnexpired); err != nil {
				rows.Close()
				return Order{}, false, fmt.Errorf("scan stock reservation: %w", err)
			}
			foundReservations++
			if status == "EXPIRED" || !isUnexpired {
				rows.Close()
				return Order{}, false, ErrReservationExpired
			}
			if status != "ACTIVE" {
				rows.Close()
				return Order{}, false, ErrInvalidReservation
			}
			reservedQuantities[productID] += quantity
			reservationsByProduct[productID] = append(reservationsByProduct[productID], reservationID)
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			return Order{}, false, fmt.Errorf("iterate stock reservations: %w", err)
		}
		rows.Close()
		if foundReservations != len(reservationIDs) {
			return Order{}, false, ErrInvalidReservation
		}
		if len(reservedQuantities) != len(quantities) {
			return Order{}, false, ErrInvalidReservation
		}
		for productID, quantity := range quantities {
			if reservedQuantities[productID] != quantity {
				return Order{}, false, ErrInvalidReservation
			}
		}
	}

	type lockedProduct struct {
		pricePaise int64
		quantity   int
	}
	lockedProducts := make([]lockedProduct, 0, len(productIDs))
	stockAfterOrder := make(map[int]int, len(productIDs))
	var subtotalPaise int64
	prices := make(map[int]int64, len(productIDs))
	for _, productID := range productIDs {
		var availableStock, reservedStock int
		err := tx.QueryRow(
			ctx,
			`SELECT available_stock, reserved_stock FROM inventory WHERE product_id = $1 FOR UPDATE`,
			productID,
		).Scan(&availableStock, &reservedStock)
		if errors.Is(err, pgx.ErrNoRows) {
			return Order{}, false, fmt.Errorf("%w: %d", ErrProductNotFound, productID)
		}
		if err != nil {
			return Order{}, false, fmt.Errorf("lock inventory for product %d: %w", productID, err)
		}

		quantity := quantities[productID]
		if len(reservationIDs) > 0 {
			if reservedStock < quantity {
				return Order{}, false, fmt.Errorf("%w: product %d reservation balance", ErrInvalidReservation, productID)
			}
		} else if availableStock < quantity {
			return Order{}, false, fmt.Errorf("%w: product %d", ErrOutOfStock, productID)
		}

		var pricePaise int64
		if err := tx.QueryRow(
			ctx,
			`SELECT (price * 100)::bigint FROM products WHERE id = $1`,
			productID,
		).Scan(&pricePaise); err != nil {
			return Order{}, false, fmt.Errorf("load product %d: %w", productID, err)
		}
		if len(reservationIDs) > 0 {
			if _, err := tx.Exec(ctx,
				`UPDATE inventory
				 SET reserved_stock = reserved_stock - $1, updated_at = NOW()
				 WHERE product_id = $2 AND reserved_stock >= $1`, quantity, productID,
			); err != nil {
				return Order{}, false, fmt.Errorf("confirm inventory reservation for product %d: %w", productID, err)
			}
			for _, reservationID := range reservationsByProduct[productID] {
				commandTag, err := tx.Exec(ctx,
					`UPDATE stock_reservations
					 SET status = 'CONFIRMED'
					 WHERE id = $1::uuid AND status = 'ACTIVE' AND expires_at > NOW()`, reservationID,
				)
				if err != nil {
					return Order{}, false, fmt.Errorf("confirm stock reservation %s: %w", reservationID, err)
				}
				if commandTag.RowsAffected() != 1 {
					return Order{}, false, ErrReservationExpired
				}
			}
		} else {
			stockAfterOrder[productID] = availableStock - quantity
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
				"ORDER_DEDUCT",
			); err != nil {
				return Order{}, false, fmt.Errorf("audit inventory for product %d: %w", productID, err)
			}
		}

		lockedProducts = append(lockedProducts, lockedProduct{
			pricePaise: pricePaise,
			quantity:   quantity,
		})
		if pricePaise > (maxAmountPaise-subtotalPaise)/int64(quantity) {
			return Order{}, false, ErrInvalidOrder
		}
		subtotalPaise += pricePaise * int64(quantity)
		prices[productID] = pricePaise
	}

	discountPaise := bundleDiscountPaise(input.BundleProductIDs, prices)
	couponCode := normalizeCouponCode(input.CouponCode)
	if couponCode != "" {
		coupon, err := loadCoupon(ctx, tx, couponCode, true)
		if err != nil {
			return Order{}, false, err
		}
		couponDiscount, err := coupon.discount(subtotalPaise - discountPaise)
		if err != nil {
			return Order{}, false, err
		}
		discountPaise += couponDiscount
		if _, err := tx.Exec(ctx, `UPDATE coupons SET used_count = used_count + 1 WHERE id = $1`, coupon.ID); err != nil {
			return Order{}, false, fmt.Errorf("record promo code redemption: %w", err)
		}
	}
	shippingPaise := shippingFeePaise(subtotalPaise)
	totalPaise := subtotalPaise - discountPaise + shippingPaise
	orderStatus := "PENDING"
	paymentMethod := "online"
	var razorpayOrderID, razorpayPaymentID string
	switch {
	case input.MockPayment != nil:
		if input.MockPayment.Amount != totalPaise {
			return Order{}, false, ErrMockOrderTotal
		}
		orderStatus = "CONFIRMED"
		paymentMethod = input.PaymentMethod
		razorpayOrderID = input.MockPayment.OrderID
		razorpayPaymentID = input.MockPayment.PaymentID
	case input.PaymentMethod == "cod":
		orderStatus = "CONFIRMED"
		paymentMethod = "cod"
	case totalPaise == 0:
		orderStatus = "PAID"
	}

	var orderID int
	if err := tx.QueryRow(
		ctx,
		`INSERT INTO orders (idempotency_key, customer_name, customer_email, shipping_address, total_amount,
		                     coupon_code, discount_amount, status, shipping_fee, payment_method, delivery_eta,
		                     razorpay_order_id, razorpay_payment_id)
		 VALUES ($1, $2, $3, $4, $5::bigint / 100.0, NULLIF($6, ''), $7::bigint / 100.0, $8, $9::bigint / 100.0, $10, $11,
		         NULLIF($12, ''), NULLIF($13, ''))
		 RETURNING id`,
		input.IdempotencyKey,
		input.CustomerName,
		input.CustomerEmail,
		input.ShippingAddress,
		totalPaise,
		couponCode,
		discountPaise,
		orderStatus,
		shippingPaise,
		paymentMethod,
		input.DeliveryETA,
		razorpayOrderID,
		razorpayPaymentID,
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
			`INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES ($1, $2, $3, $4::bigint / 100.0)`,
			orderID,
			productID,
			product.quantity,
			product.pricePaise,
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

	service.publishEvent(Event{
		Type:    "NEW_ORDER",
		OrderID: order.ID,
		Status:  order.Status,
	})
	if len(reservationIDs) == 0 {
		for productID, stockAfterDeduction := range stockAfterOrder {
			if stockAfterDeduction < 5 {
				service.publishEvent(Event{
					Type:           "LOW_STOCK_ALERT",
					ProductID:      productID,
					AvailableStock: stockAfterDeduction,
				})
			}
		}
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

func (service *OrderService) GetOrderByID(ctx context.Context, orderID int) (Order, error) {
	return getOrderByID(ctx, service.pool, orderID)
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
		`SELECT id, customer_name, customer_email, shipping_address,
		        total_amount, status, created_at, COALESCE(coupon_code, ''), discount_amount, shipping_fee, payment_method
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
			&order.CustomerName,
			&order.CustomerEmail,
			&order.ShippingAddress,
			&order.TotalAmount,
			&order.Status,
			&order.CreatedAt,
			&order.CouponCode,
			&order.DiscountAmount,
			&order.ShippingFee,
			&order.PaymentMethod,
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

func (service *OrderService) ListCustomerOrders(ctx context.Context, customerEmail string) ([]Order, error) {
	rows, err := service.pool.Query(ctx,
		`SELECT o.id, o.idempotency_key, o.customer_name, o.customer_email,
		        o.shipping_address, o.total_amount, o.status, o.created_at, COALESCE(o.coupon_code, ''), o.discount_amount, o.shipping_fee,
		        o.payment_method, o.delivery_eta, COALESCE(o.razorpay_order_id, ''), COALESCE(o.razorpay_payment_id, ''),
		        oi.product_id, p.name, p.sku, p.image_url, oi.quantity, oi.unit_price
		 FROM orders AS o
		 JOIN order_items AS oi ON oi.order_id = o.id
		 JOIN products AS p ON p.id = oi.product_id
		 WHERE o.customer_email = $1
		 ORDER BY o.created_at DESC, o.id DESC, oi.id`, customerEmail,
	)
	if err != nil {
		return nil, fmt.Errorf("list orders for customer: %w", err)
	}
	defer rows.Close()

	orders := make([]Order, 0)
	orderIndexes := make(map[int]int)
	for rows.Next() {
		var order Order
		var item OrderItem
		if err := rows.Scan(
			&order.ID, &order.IdempotencyKey, &order.CustomerName, &order.CustomerEmail,
			&order.ShippingAddress, &order.TotalAmount, &order.Status, &order.CreatedAt,
			&order.CouponCode,
			&order.DiscountAmount,
			&order.ShippingFee,
			&order.PaymentMethod, &order.DeliveryETA, &order.RazorpayOrderID, &order.RazorpayPaymentID,
			&item.ProductID, &item.ProductName, &item.SKU, &item.ImageURL, &item.Quantity, &item.UnitPrice,
		); err != nil {
			return nil, fmt.Errorf("scan customer order: %w", err)
		}
		index, exists := orderIndexes[order.ID]
		if !exists {
			order.Items = make([]OrderItem, 0, 1)
			index = len(orders)
			orderIndexes[order.ID] = index
			orders = append(orders, order)
		}
		orders[index].Items = append(orders[index].Items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate customer orders: %w", err)
	}
	return orders, nil
}

func (service *OrderService) CancelCustomerOrder(
	ctx context.Context,
	orderID int,
	customerEmail string,
) (Order, error) {
	tx, err := service.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return Order{}, fmt.Errorf("begin customer order cancellation: %w", err)
	}
	defer tx.Rollback(context.Background())

	var status string
	if err := tx.QueryRow(ctx,
		`SELECT status FROM orders
		 WHERE id = $1 AND customer_email = $2
		 FOR UPDATE`, orderID, customerEmail,
	).Scan(&status); errors.Is(err, pgx.ErrNoRows) {
		return Order{}, ErrOrderNotFound
	} else if err != nil {
		return Order{}, fmt.Errorf("lock customer order %d: %w", orderID, err)
	}
	if !isCustomerCancellable(status) {
		return Order{}, ErrOrderNotCancellable
	}

	rows, err := tx.Query(ctx,
		`SELECT product_id, quantity FROM order_items WHERE order_id = $1 ORDER BY product_id FOR UPDATE`,
		orderID,
	)
	if err != nil {
		return Order{}, fmt.Errorf("load cancelled order %d items: %w", orderID, err)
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
			return Order{}, fmt.Errorf("scan cancelled order %d item: %w", orderID, err)
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return Order{}, fmt.Errorf("iterate cancelled order %d items: %w", orderID, err)
	}
	rows.Close()

	for _, item := range items {
		commandTag, err := tx.Exec(ctx,
			`UPDATE inventory
			 SET available_stock = available_stock + $1, updated_at = NOW()
			 WHERE product_id = $2`, item.quantity, item.productID,
		)
		if err != nil {
			return Order{}, fmt.Errorf("restore customer-cancelled order %d product %d: %w",
				orderID, item.productID, err)
		}
		if commandTag.RowsAffected() != 1 {
			return Order{}, fmt.Errorf("restore customer-cancelled order %d: product %d inventory not found",
				orderID, item.productID)
		}
		if _, err := tx.Exec(ctx,
			`INSERT INTO inventory_audit_logs (product_id, change_amount, reason)
			 VALUES ($1, $2, 'CUSTOMER_CANCELLED')`, item.productID, item.quantity,
		); err != nil {
			return Order{}, fmt.Errorf("audit customer cancellation for order %d product %d: %w",
				orderID, item.productID, err)
		}
	}

	if _, err := tx.Exec(ctx,
		`UPDATE orders SET status = 'CANCELLED' WHERE id = $1 AND status = $2`,
		orderID, status,
	); err != nil {
		return Order{}, fmt.Errorf("cancel customer order %d: %w", orderID, err)
	}
	order, err := getOrderByID(ctx, tx, orderID)
	if err != nil {
		return Order{}, fmt.Errorf("load cancelled customer order %d: %w", orderID, err)
	}
	if err := tx.Commit(ctx); err != nil {
		return Order{}, fmt.Errorf("commit customer order cancellation: %w", err)
	}
	service.publishEvent(Event{Type: "ORDER_UPDATED", OrderID: order.ID, Status: order.Status})
	return order, nil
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
	service.publishEvent(Event{Type: "ORDER_UPDATED", OrderID: order.ID, Status: order.Status})
	return order, nil
}

func (service *OrderService) publishEvent(event Event) {
	if service.broker != nil {
		service.broker.PublishEvent(event)
	}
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
		        total_amount, status, created_at, COALESCE(coupon_code, ''), discount_amount,
		        shipping_fee, COALESCE(razorpay_payment_id, ''), COALESCE(razorpay_order_id, ''), payment_method, delivery_eta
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
		&order.CouponCode,
		&order.DiscountAmount,
		&order.ShippingFee,
		&order.RazorpayPaymentID,
		&order.RazorpayOrderID, &order.PaymentMethod, &order.DeliveryETA,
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
		`SELECT oi.product_id, p.name, p.sku, p.image_url, oi.quantity, oi.unit_price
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
		if err := rows.Scan(
			&item.ProductID, &item.ProductName, &item.SKU, &item.ImageURL, &item.Quantity, &item.UnitPrice,
		); err != nil {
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
	case "PENDING", "CONFIRMED", "PAID", "PACKED", "SHIPPED", "DELIVERED", "CANCELLED":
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
	case "PAID", "CONFIRMED":
		return next == "PACKED"
	case "PACKED":
		return next == "SHIPPED"
	case "SHIPPED":
		return next == "DELIVERED"
	default:
		return false
	}
}

func isCustomerCancellable(status string) bool {
	return status == "PENDING" || status == "PAID" || status == "CONFIRMED"
}
