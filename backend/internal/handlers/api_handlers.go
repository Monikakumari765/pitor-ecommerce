package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/mail"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"pitor/backend/internal/middleware"
	"pitor/backend/internal/services"
)

type APIHandlers struct {
	pool         *pgxpool.Pool
	orderService *services.OrderService
}

type Product struct {
	ID             int     `json:"id"`
	SKU            string  `json:"sku"`
	Name           string  `json:"name"`
	Category       string  `json:"category"`
	Price          float64 `json:"price"`
	ImageURL       string  `json:"image_url"`
	AvailableStock int     `json:"available_stock"`
	ReservedStock  int     `json:"reserved_stock"`
}

type RestockRequest struct {
	Quantity int `json:"quantity"`
}

type CreateOrderRequest struct {
	CustomerName    string          `json:"customer_name"`
	CustomerEmail   string          `json:"customer_email"`
	ShippingAddress json.RawMessage `json:"shipping_address"`
	Items           []struct {
		ProductID int `json:"product_id"`
		Quantity  int `json:"quantity"`
	} `json:"items"`
}

type UpdateOrderStatusRequest struct {
	Status string `json:"status"`
}

func NewAPIHandlers(pool *pgxpool.Pool) *APIHandlers {
	return &APIHandlers{
		pool:         pool,
		orderService: services.NewOrderService(pool),
	}
}

func (handlers *APIHandlers) RegisterRoutes(router gin.IRouter) {
	api := router.Group("/api")
	api.GET("/products", handlers.GetProducts)
	api.POST("/inventory/:productId/restock", middleware.AuthRequired(), middleware.AdminOnly(), handlers.RestockInventory)
	api.GET("/orders", handlers.GetOrders)
	api.POST("/orders", handlers.CreateOrder)
	api.PATCH("/orders/:id/status", middleware.AuthRequired(), middleware.AdminOnly(), handlers.UpdateOrderStatus)
}

func (handlers *APIHandlers) GetProducts(c *gin.Context) {
	rows, err := handlers.pool.Query(
		c.Request.Context(),
		`SELECT p.id, p.sku, p.name, p.category, p.price, p.image_url,
		        i.available_stock, i.reserved_stock
		 FROM products AS p
		 JOIN inventory AS i ON i.product_id = p.id
		 ORDER BY p.id`,
	)
	if err != nil {
		c.Error(fmt.Errorf("query products: %w", err))
		c.JSON(500, gin.H{"error": "could not load products"})
		return
	}
	defer rows.Close()

	products := make([]Product, 0)
	for rows.Next() {
		var product Product
		if err := rows.Scan(
			&product.ID,
			&product.SKU,
			&product.Name,
			&product.Category,
			&product.Price,
			&product.ImageURL,
			&product.AvailableStock,
			&product.ReservedStock,
		); err != nil {
			c.Error(fmt.Errorf("scan product: %w", err))
			c.JSON(500, gin.H{"error": "could not load products"})
			return
		}
		products = append(products, product)
	}
	if err := rows.Err(); err != nil {
		c.Error(fmt.Errorf("iterate products: %w", err))
		c.JSON(500, gin.H{"error": "could not load products"})
		return
	}

	c.JSON(200, products)
}

func (handlers *APIHandlers) RestockInventory(c *gin.Context) {
	productID, err := strconv.Atoi(c.Param("productId"))
	if err != nil || productID <= 0 {
		c.JSON(400, gin.H{"error": "productId must be a positive integer"})
		return
	}

	var request RestockRequest
	if err := c.ShouldBindJSON(&request); err != nil || request.Quantity <= 0 {
		c.JSON(400, gin.H{"error": "quantity must be a positive integer"})
		return
	}

	ctx := c.Request.Context()
	tx, err := handlers.pool.Begin(ctx)
	if err != nil {
		c.Error(fmt.Errorf("begin restock transaction: %w", err))
		c.JSON(500, gin.H{"error": "could not restock inventory"})
		return
	}
	defer tx.Rollback(context.Background())

	var availableStock int
	err = tx.QueryRow(
		ctx,
		`UPDATE inventory
		 SET available_stock = available_stock + $1, updated_at = NOW()
		 WHERE product_id = $2
		 RETURNING available_stock`,
		request.Quantity,
		productID,
	).Scan(&availableStock)
	if errors.Is(err, pgx.ErrNoRows) {
		c.JSON(404, gin.H{"error": "product inventory not found"})
		return
	}
	if err != nil {
		c.Error(fmt.Errorf("update inventory for product %d: %w", productID, err))
		c.JSON(500, gin.H{"error": "could not restock inventory"})
		return
	}
	if _, err := tx.Exec(
		ctx,
		`INSERT INTO inventory_audit_logs (product_id, change_amount, reason) VALUES ($1, $2, $3)`,
		productID,
		request.Quantity,
		"RESTOCK",
	); err != nil {
		c.Error(fmt.Errorf("audit restock for product %d: %w", productID, err))
		c.JSON(500, gin.H{"error": "could not restock inventory"})
		return
	}
	if err := tx.Commit(ctx); err != nil {
		c.Error(fmt.Errorf("commit restock for product %d: %w", productID, err))
		c.JSON(500, gin.H{"error": "could not restock inventory"})
		return
	}

	c.JSON(200, gin.H{
		"product_id":      productID,
		"added_quantity":  request.Quantity,
		"available_stock": availableStock,
	})
}

func (handlers *APIHandlers) GetOrders(c *gin.Context) {
	orders, err := handlers.orderService.ListOrders(c.Request.Context())
	if err != nil {
		c.Error(fmt.Errorf("list orders: %w", err))
		c.JSON(500, gin.H{"error": "could not load orders"})
		return
	}
	c.JSON(200, orders)
}

func (handlers *APIHandlers) CreateOrder(c *gin.Context) {
	idempotencyKey := strings.TrimSpace(c.GetHeader("Idempotency-Key"))
	if idempotencyKey == "" || len(idempotencyKey) > 100 {
		c.JSON(400, gin.H{"error": "Idempotency-Key header is required and must be at most 100 characters"})
		return
	}

	existingOrder, err := handlers.orderService.GetOrderByIdempotencyKey(
		c.Request.Context(),
		idempotencyKey,
	)
	if err == nil {
		c.JSON(200, existingOrder)
		return
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		c.Error(fmt.Errorf("check order idempotency key: %w", err))
		c.JSON(500, gin.H{"error": "could not check order idempotency"})
		return
	}

	var request CreateOrderRequest
	if err := c.ShouldBindJSON(&request); err != nil {
		c.JSON(400, gin.H{"error": "invalid order request"})
		return
	}
	if strings.TrimSpace(request.CustomerName) == "" {
		c.JSON(400, gin.H{"error": "customer_name is required"})
		return
	}
	address, err := normalizeAddress(request.ShippingAddress)
	if err != nil {
		c.JSON(400, gin.H{"error": "shipping_address is required and must be a string or JSON object"})
		return
	}
	email, err := mail.ParseAddress(request.CustomerEmail)
	if err != nil || email.Address != request.CustomerEmail {
		c.JSON(400, gin.H{"error": "customer_email must be a valid email address"})
		return
	}

	items := make([]services.CreateOrderItemInput, len(request.Items))
	for index, item := range request.Items {
		items[index] = services.CreateOrderItemInput{
			ProductID: item.ProductID,
			Quantity:  item.Quantity,
		}
	}
	order, created, err := handlers.orderService.CreateOrder(c.Request.Context(), services.CreateOrderInput{
		IdempotencyKey:  idempotencyKey,
		CustomerName:    strings.TrimSpace(request.CustomerName),
		CustomerEmail:   request.CustomerEmail,
		ShippingAddress: address,
		Items:           items,
	})
	if err != nil {
		switch {
		case errors.Is(err, services.ErrInvalidOrder):
			c.JSON(400, gin.H{"error": "order must include valid items and customer details"})
		case errors.Is(err, services.ErrOutOfStock):
			c.JSON(409, gin.H{"error": "out of stock"})
		case errors.Is(err, services.ErrProductNotFound):
			c.JSON(404, gin.H{"error": "product not found"})
		default:
			c.Error(fmt.Errorf("create order: %w", err))
			c.JSON(500, gin.H{"error": "could not create order"})
		}
		return
	}

	statusCode := 200
	if created {
		statusCode = 201
	}
	c.JSON(statusCode, order)
}

func (handlers *APIHandlers) UpdateOrderStatus(c *gin.Context) {
	orderID, err := strconv.Atoi(c.Param("id"))
	if err != nil || orderID <= 0 {
		c.JSON(400, gin.H{"error": "id must be a positive integer"})
		return
	}

	var request UpdateOrderStatusRequest
	if err := c.ShouldBindJSON(&request); err != nil || strings.TrimSpace(request.Status) == "" {
		c.JSON(400, gin.H{"error": "status is required"})
		return
	}

	order, err := handlers.orderService.UpdateOrderStatus(
		c.Request.Context(),
		orderID,
		request.Status,
	)
	if err != nil {
		switch {
		case errors.Is(err, services.ErrOrderNotFound):
			c.JSON(404, gin.H{"error": "order not found"})
		case errors.Is(err, services.ErrInvalidTransition):
			c.JSON(409, gin.H{"error": "invalid order status transition"})
		default:
			c.Error(fmt.Errorf("update order status: %w", err))
			c.JSON(500, gin.H{"error": "could not update order status"})
		}
		return
	}
	c.JSON(200, order)
}

func normalizeAddress(raw json.RawMessage) (string, error) {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 || !json.Valid(trimmed) || bytes.Equal(trimmed, []byte("null")) {
		return "", errors.New("shipping address is required")
	}
	if trimmed[0] == '"' {
		var address string
		if err := json.Unmarshal(trimmed, &address); err != nil {
			return "", err
		}
		if strings.TrimSpace(address) == "" {
			return "", errors.New("shipping address is required")
		}
		return address, nil
	}
	if trimmed[0] != '{' {
		return "", errors.New("shipping address must be a JSON object or string")
	}
	var address map[string]any
	if err := json.Unmarshal(trimmed, &address); err != nil || address == nil {
		return "", errors.New("shipping address must be a JSON object")
	}
	return string(trimmed), nil
}
