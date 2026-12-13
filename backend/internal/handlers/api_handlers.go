package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"net/mail"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"pitor/backend/internal/middleware"
	"pitor/backend/internal/services"
)

type APIHandlers struct {
	pool               *pgxpool.Pool
	orderService       *services.OrderService
	reservationService *services.ReservationService
	lookupPincode      func(context.Context, string) (string, string, error)
	razorpay           *RazorpayHandlers
}

type Product struct {
	ID                  int       `json:"id"`
	SKU                 string    `json:"sku"`
	Name                string    `json:"name"`
	Category            string    `json:"category"`
	Brand               string    `json:"brand"`
	CreatedAt           time.Time `json:"created_at"`
	Price               float64   `json:"price"`
	OriginalPrice       *float64  `json:"original_price"`
	ImageURL            string    `json:"image_url"`
	Description         string    `json:"description"`
	CareNotes           string    `json:"care_notes"`
	Tags                []string  `json:"tags"`
	Specs               []string  `json:"specs"`
	AvailableStock      int       `json:"available_stock"`
	ReservedStock       int       `json:"reserved_stock"`
	AvgRating           float64   `json:"avg_rating"`
	ReviewCount         int64     `json:"review_count"`
	SampleReviewCount   int64     `json:"sample_review_count"`
	SampleFiveStarCount *int      `json:"sample_five_star_count,omitempty"`
}

func (product Product) MarshalJSON() ([]byte, error) {
	type fields Product
	return json.Marshal(struct {
		fields
		Rating      float64 `json:"rating"`
		ReviewCount int64   `json:"reviewCount"`
		Stock       int     `json:"stock"`
	}{
		fields:      fields(product),
		Rating:      product.AvgRating,
		ReviewCount: product.ReviewCount,
		Stock:       product.AvailableStock,
	})
}

const productColumns = `p.id, p.sku, p.name, p.category, p.price, p.original_price, p.image_url,
	p.description, p.care_notes, p.tags, p.brand, p.specs, p.created_at,
	i.available_stock, i.reserved_stock, COALESCE(reviews.avg_rating, 0)::float8 AS avg_rating,
	COALESCE(reviews.review_count, 0) AS review_count,
	COALESCE(profile.rating_tenths, 0), COALESCE(profile.review_count, 0)`

const productReviewTotals = `LEFT JOIN (
	SELECT product_id, AVG(rating) AS avg_rating, COUNT(id) AS review_count
	FROM product_reviews
	WHERE NOT is_sample
	GROUP BY product_id
) AS reviews ON reviews.product_id = p.id
LEFT JOIN catalog_review_profiles AS profile ON profile.sku = p.sku`

type RestockRequest struct {
	Quantity int `json:"quantity"`
}

type CreateOrderRequest struct {
	CustomerName     string               `json:"customer_name"`
	CustomerEmail    string               `json:"customer_email"`
	FirebaseUID      string               `json:"firebaseUid"`
	ShippingAddress  json.RawMessage      `json:"shipping_address"`
	PaymentMethod    string               `json:"payment_method"`
	DeliveryETA      string               `json:"delivery_eta"`
	MockPayment      *mockCheckoutPayment `json:"mock_payment"`
	ReservationID    string               `json:"reservation_id"`
	ReservationIDs   []string             `json:"reservation_ids"`
	CouponCode       string               `json:"coupon_code"`
	BundleProductIDs [][]int              `json:"bundle_product_ids"`
	Items            []struct {
		ProductID int `json:"product_id"`
		Quantity  int `json:"quantity"`
	} `json:"items"`
}

type CreateReservationRequest struct {
	Items []struct {
		ProductID int `json:"product_id"`
		Quantity  int `json:"quantity"`
	} `json:"items"`
}

type UpdateOrderStatusRequest struct {
	Status string `json:"status"`
}

type InventoryAuditLog struct {
	ID           int       `json:"id"`
	ProductID    int       `json:"product_id"`
	SKU          string    `json:"sku"`
	Name         string    `json:"name"`
	ChangeAmount int       `json:"change_amount"`
	Reason       string    `json:"reason"`
	CreatedAt    time.Time `json:"created_at"`
}

type CreateProductRequest struct {
	SKU          string   `json:"sku"`
	Name         string   `json:"name"`
	Category     string   `json:"category"`
	Price        *float64 `json:"price"`
	ImageURL     string   `json:"image_url"`
	InitialStock *int     `json:"initial_stock"`
}

func NewAPIHandlers(pool *pgxpool.Pool, brokers ...*services.EventBroker) *APIHandlers {
	broker := services.NewEventBroker()
	if len(brokers) > 0 && brokers[0] != nil {
		broker = brokers[0]
	}
	return &APIHandlers{
		pool:               pool,
		orderService:       services.NewOrderService(pool, broker),
		reservationService: services.NewReservationService(pool, broker),
		lookupPincode:      NewDeliveryHandlers(pool).lookupPincode,
	}
}

func (handlers *APIHandlers) RegisterRoutes(router gin.IRouter, razorpay *RazorpayHandlers) {
	handlers.razorpay = razorpay
	api := router.Group("/api")
	admin := api.Group("/admin", middleware.AuthRequired(), middleware.AdminOnly())
	admin.GET("/analytics", handlers.GetAnalytics)
	admin.GET("/audit-logs", handlers.GetAuditLogs)
	admin.POST("/products", handlers.CreateProduct)
	api.GET("/products", handlers.GetProducts)
	api.POST("/reservations", middleware.AuthRequired(), handlers.CreateReservation)
	api.POST("/inventory/:productId/restock", middleware.AuthRequired(), middleware.AdminOnly(), handlers.RestockInventory)
	adminOrders := middleware.AdminOnly()
	api.GET("/orders", middleware.AuthRequired(), func(c *gin.Context) {
		if c.Query("scope") == "mine" {
			// The customer response ends the chain before the admin listing.
			c.Abort()
			handlers.GetMyOrders(c)
			return
		}
		adminOrders(c)
	}, handlers.GetOrders)
	api.POST("/orders", middleware.AuthRequired(), handlers.CreateOrder)
	api.GET("/my-orders", middleware.AuthRequired(), handlers.GetMyOrders)
	api.GET("/orders/:id/invoice", middleware.AuthRequired(), handlers.DownloadOrderInvoice)
	api.POST("/orders/:id/cancel", middleware.AuthRequired(), handlers.CancelMyOrder)
	api.PATCH("/orders/:id/status", middleware.AuthRequired(), middleware.AdminOnly(), handlers.UpdateOrderStatus)
}

func (handlers *APIHandlers) GetAnalytics(c *gin.Context) {
	var result []byte
	err := handlers.pool.QueryRow(c.Request.Context(), `
		WITH paid_orders AS NOT MATERIALIZED (
			SELECT id, created_at, total_amount, discount_amount, shipping_fee
			FROM orders
			WHERE status IN ('PAID', 'PACKED', 'SHIPPED', 'DELIVERED')
			  AND (payment_method <> 'cod' OR status = 'DELIVERED')
		),
		days AS (
			SELECT CURRENT_DATE - day_offset AS date
			FROM generate_series(0, 6) AS day_offset
		),
		recent_sales AS (
			SELECT DATE(created_at) AS date, SUM(total_amount) AS revenue
			FROM paid_orders
			WHERE created_at >= CURRENT_DATE - 6 AND created_at < CURRENT_DATE + 1
			GROUP BY DATE(created_at)
		),
		daily_revenue AS (
			SELECT days.date, COALESCE(recent_sales.revenue, 0) AS revenue
			FROM days LEFT JOIN recent_sales USING (date)
		),
		sold_items AS (
			SELECT p.id AS product_id, p.name, p.category, oi.quantity,
				oi.quantity * oi.unit_price * CASE WHEN o.discount_amount = 0 THEN 1
					ELSE (o.total_amount - o.shipping_fee) / (o.total_amount - o.shipping_fee + o.discount_amount) END AS net_revenue
			FROM paid_orders AS o
			JOIN order_items AS oi ON oi.order_id = o.id
			JOIN products AS p ON p.id = oi.product_id
		),
		category_sales AS (
			SELECT category, SUM(quantity) AS units_sold, ROUND(SUM(net_revenue), 2) AS revenue
			FROM sold_items
			GROUP BY category
		),
		top_products AS (
			SELECT product_id, name, SUM(quantity) AS units_sold
			FROM sold_items
			GROUP BY product_id, name
			ORDER BY units_sold DESC, product_id
			LIMIT 5
		)
		SELECT jsonb_build_object(
			'daily_revenue', (SELECT jsonb_agg(to_jsonb(d) ORDER BY d.date) FROM daily_revenue AS d),
			'category_sales', COALESCE(
				(SELECT jsonb_agg(to_jsonb(s) ORDER BY s.units_sold DESC, s.category) FROM category_sales AS s),
				'[]'::jsonb),
			'top_products', COALESCE(
				(SELECT jsonb_agg(to_jsonb(p) ORDER BY p.units_sold DESC, p.product_id) FROM top_products AS p),
				'[]'::jsonb)
		)`).Scan(&result)
	if err != nil {
		c.Error(fmt.Errorf("load sales analytics: %w", err))
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not load sales analytics"})
		return
	}
	c.Data(http.StatusOK, "application/json; charset=utf-8", result)
}

func (handlers *APIHandlers) GetAuditLogs(c *gin.Context) {
	rows, err := handlers.pool.Query(c.Request.Context(),
		`SELECT audit.id, audit.product_id, product.sku, product.name,
		        audit.change_amount, audit.reason, audit.created_at
		 FROM inventory_audit_logs AS audit
		 JOIN products AS product ON product.id = audit.product_id
		 ORDER BY audit.created_at DESC, audit.id DESC
		 LIMIT 100`,
	)
	if err != nil {
		c.Error(fmt.Errorf("query inventory audit logs: %w", err))
		c.JSON(500, gin.H{"error": "could not load inventory audit logs"})
		return
	}
	defer rows.Close()

	logs := make([]InventoryAuditLog, 0)
	for rows.Next() {
		var auditLog InventoryAuditLog
		if err := rows.Scan(
			&auditLog.ID,
			&auditLog.ProductID,
			&auditLog.SKU,
			&auditLog.Name,
			&auditLog.ChangeAmount,
			&auditLog.Reason,
			&auditLog.CreatedAt,
		); err != nil {
			c.Error(fmt.Errorf("scan inventory audit log: %w", err))
			c.JSON(500, gin.H{"error": "could not load inventory audit logs"})
			return
		}
		logs = append(logs, auditLog)
	}
	if err := rows.Err(); err != nil {
		c.Error(fmt.Errorf("iterate inventory audit logs: %w", err))
		c.JSON(500, gin.H{"error": "could not load inventory audit logs"})
		return
	}
	c.JSON(200, logs)
}

func (handlers *APIHandlers) CreateProduct(c *gin.Context) {
	var request CreateProductRequest
	if err := c.ShouldBindJSON(&request); err != nil ||
		strings.TrimSpace(request.SKU) == "" || len(request.SKU) > 100 ||
		strings.TrimSpace(request.Name) == "" || len(request.Name) > 200 ||
		strings.TrimSpace(request.Category) == "" || len(request.Category) > 100 ||
		request.Price == nil || math.IsNaN(*request.Price) || math.IsInf(*request.Price, 0) ||
		*request.Price < 0 || *request.Price > 99999999.99 ||
		request.InitialStock == nil || *request.InitialStock <= 0 || *request.InitialStock > 2147483647 {
		c.JSON(400, gin.H{"error": "sku, name, category, non-negative price, and positive initial_stock are required"})
		return
	}

	ctx := c.Request.Context()
	tx, err := handlers.pool.Begin(ctx)
	if err != nil {
		c.Error(fmt.Errorf("begin product creation: %w", err))
		c.JSON(500, gin.H{"error": "could not create product"})
		return
	}
	defer tx.Rollback(context.Background())

	product := Product{
		SKU:            strings.TrimSpace(request.SKU),
		Name:           strings.TrimSpace(request.Name),
		Category:       strings.TrimSpace(request.Category),
		Price:          *request.Price,
		ImageURL:       strings.TrimSpace(request.ImageURL),
		AvailableStock: *request.InitialStock,
		Tags:           []string{},
	}
	err = tx.QueryRow(ctx,
		`INSERT INTO products (sku, name, category, price, image_url)
		 VALUES ($1, $2, $3, $4, $5)
		 RETURNING id, brand, specs, created_at`,
		product.SKU, product.Name, product.Category, product.Price, product.ImageURL,
	).Scan(&product.ID, &product.Brand, &product.Specs, &product.CreatedAt)
	if err != nil {
		var pgError *pgconn.PgError
		if errors.As(err, &pgError) && pgError.Code == "23505" {
			c.JSON(409, gin.H{"error": "a product with that SKU already exists"})
			return
		}
		c.Error(fmt.Errorf("insert product: %w", err))
		c.JSON(500, gin.H{"error": "could not create product"})
		return
	}
	if _, err := tx.Exec(ctx,
		`INSERT INTO inventory (product_id, available_stock) VALUES ($1, $2)`,
		product.ID, product.AvailableStock,
	); err != nil {
		c.Error(fmt.Errorf("initialize inventory for product %d: %w", product.ID, err))
		c.JSON(500, gin.H{"error": "could not create product"})
		return
	}
	if _, err := tx.Exec(ctx,
		`INSERT INTO inventory_audit_logs (product_id, change_amount, reason)
		 VALUES ($1, $2, 'INITIAL_STOCK')`,
		product.ID, product.AvailableStock,
	); err != nil {
		c.Error(fmt.Errorf("record initial stock for product %d: %w", product.ID, err))
		c.JSON(500, gin.H{"error": "could not create product"})
		return
	}
	if err := tx.Commit(ctx); err != nil {
		c.Error(fmt.Errorf("commit product creation: %w", err))
		c.JSON(500, gin.H{"error": "could not create product"})
		return
	}

	product.fillSpecs()
	product.applySampleRating(reviewSampleProfile{})
	c.JSON(201, product)
}

func (handlers *APIHandlers) CreateReservation(c *gin.Context) {
	var request CreateReservationRequest
	if err := c.ShouldBindJSON(&request); err != nil || len(request.Items) == 0 {
		c.JSON(400, gin.H{"error": "items are required"})
		return
	}
	items := make([]services.ReservationItem, len(request.Items))
	for index, item := range request.Items {
		items[index] = services.ReservationItem{ProductID: item.ProductID, Quantity: item.Quantity}
	}
	email, ok := authenticatedEmail(c, handlers.pool)
	if !ok {
		return
	}
	reservations, err := handlers.reservationService.ReserveStock(c.Request.Context(), items, email)
	if err != nil {
		switch {
		case errors.Is(err, services.ErrInvalidOrder):
			c.JSON(400, gin.H{"error": "reservation items or customer email are invalid"})
		case errors.Is(err, services.ErrOutOfStock):
			c.JSON(409, gin.H{"error": "out of stock"})
		case errors.Is(err, services.ErrProductNotFound):
			c.JSON(404, gin.H{"error": "product not found"})
		default:
			c.Error(fmt.Errorf("reserve stock: %w", err))
			c.JSON(500, gin.H{"error": "could not reserve stock"})
		}
		return
	}
	if len(reservations) == 1 {
		c.JSON(201, reservations[0])
		return
	}
	c.JSON(201, gin.H{
		"reservation_id": reservations[0].ReservationID,
		"expires_at":     reservations[0].ExpiresAt,
		"reservations":   reservations,
	})
}

func (handlers *APIHandlers) GetProducts(c *gin.Context) {
	search := strings.TrimSpace(c.Query("search"))
	searchPattern := "%" + search + "%"
	category := strings.TrimSpace(c.Query("category"))
	inStock := strings.EqualFold(strings.TrimSpace(c.Query("in_stock")), "true")
	orderBy := "p.id ASC"
	sortOption := c.Query("sort")
	switch sortOption {
	case "price_asc":
		orderBy = "p.price ASC, p.id ASC"
	case "price_desc":
		orderBy = "p.price DESC, p.id ASC"
	case "stock_asc":
		orderBy = "i.available_stock ASC, p.id ASC"
	case "newest":
		orderBy = "p.created_at DESC, p.id DESC"
	}

	rows, err := handlers.pool.Query(
		c.Request.Context(),
		fmt.Sprintf(`SELECT %s
		 FROM products AS p
		 JOIN inventory AS i ON i.product_id = p.id
		 %s
		 WHERE ($1 = '' OR p.name ILIKE $2 OR p.sku ILIKE $2 OR p.category ILIKE $2)
		   AND ($3 = '' OR p.category = $3)
		   AND (NOT $4 OR i.available_stock > 0)
		 ORDER BY %s`, productColumns, productReviewTotals, orderBy),
		search,
		searchPattern,
		category,
		inStock,
	)
	if err != nil {
		c.Error(fmt.Errorf("query products: %w", err))
		c.JSON(500, gin.H{"error": "could not load products"})
		return
	}
	products, err := pgx.CollectRows(rows, scanProduct)
	if err != nil {
		c.Error(fmt.Errorf("read products: %w", err))
		c.JSON(500, gin.H{"error": "could not load products"})
		return
	}

	if sortOption == "top_rated" {
		sort.SliceStable(products, func(i, j int) bool {
			left, right := products[i], products[j]
			leftStars, rightStars := math.Round(left.AvgRating*10), math.Round(right.AvgRating*10)
			if leftStars != rightStars {
				return leftStars > rightStars
			}
			return left.ReviewCount > right.ReviewCount
		})
	}
	c.JSON(200, products)
}

func scanProduct(row pgx.CollectableRow) (Product, error) {
	var product Product
	var profile reviewSampleProfile
	err := row.Scan(
		&product.ID, &product.SKU, &product.Name, &product.Category,
		&product.Price, &product.OriginalPrice, &product.ImageURL, &product.Description, &product.CareNotes, &product.Tags,
		&product.Brand, &product.Specs, &product.CreatedAt,
		&product.AvailableStock, &product.ReservedStock,
		&product.AvgRating, &product.ReviewCount, &profile.ratingTenths, &profile.count,
	)
	if err != nil {
		return Product{}, err
	}
	product.fillSpecs()
	product.applySampleRating(profile)
	return product, nil
}

func (product *Product) fillSpecs() {
	specs := make([]string, 0, 2)
	for _, entries := range [][]string{product.Specs, product.Tags, {"Category: " + product.Category, "Item code: " + product.SKU}} {
		for _, entry := range entries {
			entry = strings.TrimSpace(entry)
			if entry == "" || (len(specs) > 0 && specs[0] == entry) {
				continue
			}
			specs = append(specs, entry)
			if len(specs) == 2 {
				product.Specs = specs
				return
			}
		}
	}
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
		"ADMIN_RESTOCK",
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

func (handlers *APIHandlers) GetMyOrders(c *gin.Context) {
	c.Header("Cache-Control", "private, no-store")
	email, ok := authenticatedEmail(c, handlers.pool)
	if !ok {
		return
	}
	orders, err := handlers.orderService.ListCustomerOrders(c.Request.Context(), email)
	if err != nil {
		c.Error(fmt.Errorf("list customer orders: %w", err))
		c.JSON(500, gin.H{"error": "could not load your orders"})
		return
	}
	c.JSON(200, orders)
}

func (handlers *APIHandlers) DownloadOrderInvoice(c *gin.Context) {
	orderID, err := strconv.Atoi(c.Param("id"))
	if err != nil || orderID <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id must be a positive integer"})
		return
	}

	var email string
	isAdmin := c.GetString("role") == "ADMIN"
	if !isAdmin {
		var ok bool
		email, ok = authenticatedEmail(c, handlers.pool)
		if !ok {
			return
		}
	}
	order, err := handlers.orderService.GetOrderByID(c.Request.Context(), orderID)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && !isAdmin && !strings.EqualFold(order.CustomerEmail, email)) {
		c.JSON(http.StatusNotFound, gin.H{"error": "order not found"})
		return
	}
	if err != nil {
		c.Error(fmt.Errorf("load invoice order %d: %w", orderID, err))
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not load order invoice"})
		return
	}

	pdf, err := services.GenerateOrderInvoicePDF(order, order.Items)
	if err != nil {
		c.Error(fmt.Errorf("generate invoice for order %d: %w", orderID, err))
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not generate order invoice"})
		return
	}

	filename := fmt.Sprintf(`attachment; filename="Pitor-Invoice-%d.pdf"`, orderID)
	c.DataFromReader(http.StatusOK, int64(len(pdf)), "application/pdf", bytes.NewReader(pdf), map[string]string{
		"Content-Disposition": filename,
		"Cache-Control":       "private, no-store",
	})
}

func (handlers *APIHandlers) CancelMyOrder(c *gin.Context) {
	orderID, err := strconv.Atoi(c.Param("id"))
	if err != nil || orderID <= 0 {
		c.JSON(400, gin.H{"error": "id must be a positive integer"})
		return
	}
	email, ok := authenticatedEmail(c, handlers.pool)
	if !ok {
		return
	}
	order, err := handlers.orderService.CancelCustomerOrder(c.Request.Context(), orderID, email)
	if err != nil {
		switch {
		case errors.Is(err, services.ErrOrderNotFound):
			c.JSON(404, gin.H{"error": "order not found"})
		case errors.Is(err, services.ErrOrderNotCancellable):
			c.JSON(409, gin.H{"error": "order can no longer be cancelled"})
		default:
			c.Error(fmt.Errorf("cancel customer order: %w", err))
			c.JSON(500, gin.H{"error": "could not cancel order"})
		}
		return
	}
	c.JSON(200, order)
}

func authenticatedEmail(c *gin.Context, pool *pgxpool.Pool) (string, bool) {
	userID, exists := c.Get("userID")
	if !exists {
		c.JSON(401, gin.H{"error": "authentication required"})
		return "", false
	}
	id, ok := userID.(int)
	if !ok || id <= 0 {
		c.JSON(401, gin.H{"error": "invalid authenticated user"})
		return "", false
	}
	var email string
	if err := pool.QueryRow(c.Request.Context(),
		`SELECT email FROM users WHERE id = $1`, id,
	).Scan(&email); errors.Is(err, pgx.ErrNoRows) {
		c.JSON(401, gin.H{"error": "authenticated account no longer exists"})
		return "", false
	} else if err != nil {
		c.Error(fmt.Errorf("load authenticated user's email: %w", err))
		c.JSON(500, gin.H{"error": "could not identify authenticated user"})
		return "", false
	}
	return email, true
}

func (handlers *APIHandlers) CreateOrder(c *gin.Context) {
	idempotencyKey := strings.TrimSpace(c.GetHeader("Idempotency-Key"))
	if idempotencyKey == "" || len(idempotencyKey) > 100 {
		c.JSON(400, gin.H{"error": "Idempotency-Key header is required and must be at most 100 characters"})
		return
	}

	accountEmail, ok := authenticatedEmail(c, handlers.pool)
	if !ok {
		return
	}
	existingOrder, err := handlers.orderService.GetOrderByIdempotencyKey(
		c.Request.Context(),
		idempotencyKey,
	)
	if err == nil {
		if existingOrder.CustomerEmail != accountEmail {
			c.JSON(409, gin.H{"error": "Idempotency-Key is already in use"})
			return
		}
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
	if !strings.EqualFold(email.Address, strings.TrimSpace(accountEmail)) {
		c.JSON(400, gin.H{"error": "customer_email must match the signed-in account"})
		return
	}
	if request.FirebaseUID != "" && request.FirebaseUID != c.GetString("firebaseUID") {
		c.JSON(http.StatusForbidden, gin.H{"error": "firebaseUid must match the signed-in account"})
		return
	}

	var mockPayment *services.MockOrderPayment
	if request.MockPayment != nil {
		if handlers.razorpay == nil || !handlers.razorpay.verifyMockCheckout(*request.MockPayment, request.PaymentMethod, accountEmail, idempotencyKey) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "a valid mock checkout registration is required"})
			return
		}
		mockPayment = &services.MockOrderPayment{
			OrderID:   request.MockPayment.RazorpayOrderID,
			PaymentID: request.MockPayment.RazorpayPaymentID,
			Amount:    request.MockPayment.Amount,
		}
	} else if request.PaymentMethod != "" && request.PaymentMethod != "online" && request.PaymentMethod != "cod" {
		c.JSON(400, gin.H{"error": "choose online payment or cash on delivery"})
		return
	}
	deliveryETA := strings.TrimSpace(request.DeliveryETA)
	if len(deliveryETA) > 80 {
		c.JSON(400, gin.H{"error": "delivery estimate is too long"})
		return
	}
	if request.PaymentMethod == "cod" {
		var shipping struct {
			PostalCode string `json:"postal_code"`
		}
		if json.Unmarshal(request.ShippingAddress, &shipping) != nil || !indianPincode.MatchString(shipping.PostalCode) {
			c.JSON(400, gin.H{"error": "cash on delivery requires a valid delivery pincode"})
			return
		}
		district, _, err := handlers.lookupPincode(c.Request.Context(), shipping.PostalCode)
		if errors.Is(err, errPincodeNotFound) {
			c.JSON(400, gin.H{"error": "cash on delivery is unavailable for this pincode"})
			return
		}
		if err != nil {
			c.JSON(502, gin.H{"error": "could not confirm cash on delivery for this pincode"})
			return
		}
		deliveryETA = "3–5 business days"
		if strings.EqualFold(district, "Indore") || strings.EqualFold(district, "Patna") {
			deliveryETA = "1–2 days"
		}
	}

	items := make([]services.CreateOrderItemInput, len(request.Items))
	for index, item := range request.Items {
		items[index] = services.CreateOrderItemInput{
			ProductID: item.ProductID,
			Quantity:  item.Quantity,
		}
	}
	order, created, err := handlers.orderService.CreateOrder(c.Request.Context(), services.CreateOrderInput{
		IdempotencyKey:   idempotencyKey,
		ReservationID:    request.ReservationID,
		ReservationIDs:   request.ReservationIDs,
		CouponCode:       request.CouponCode,
		BundleProductIDs: request.BundleProductIDs,
		CustomerName:     strings.TrimSpace(request.CustomerName),
		CustomerEmail:    accountEmail,
		ShippingAddress:  address,
		PaymentMethod:    request.PaymentMethod,
		MockPayment:      mockPayment,
		DeliveryETA:      deliveryETA,
		Items:            items,
	})
	if err != nil {
		var couponErr services.CouponError
		switch {
		case errors.As(err, &couponErr):
			c.JSON(409, gin.H{"code": "COUPON_INVALID", "error": couponErr.Error()})
		case errors.Is(err, services.ErrInvalidBundle):
			c.JSON(400, gin.H{"code": "BUNDLE_INVALID", "error": err.Error()})
		case errors.Is(err, services.ErrMockOrderTotal):
			c.JSON(409, gin.H{"error": "the mock checkout total no longer matches the current cart price"})
		case errors.Is(err, services.ErrInvalidOrder):
			c.JSON(400, gin.H{"error": "order must include valid items and customer details"})
		case errors.Is(err, services.ErrOutOfStock):
			c.JSON(409, gin.H{"error": "out of stock"})
		case errors.Is(err, services.ErrReservationExpired):
			c.JSON(409, gin.H{"error": "stock reservation expired; reserve stock again"})
		case errors.Is(err, services.ErrInvalidReservation):
			c.JSON(400, gin.H{"error": "invalid stock reservation"})
		case errors.Is(err, services.ErrProductNotFound):
			c.JSON(404, gin.H{"error": "product not found"})
		default:
			c.Error(fmt.Errorf("create order: %w", err))
			c.JSON(500, gin.H{"error": "could not create order"})
		}
		return
	}

	if order.CustomerEmail != accountEmail {
		c.JSON(409, gin.H{"error": "Idempotency-Key is already in use"})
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
