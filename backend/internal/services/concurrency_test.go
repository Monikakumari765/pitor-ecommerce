package services

import (
	"context"
	"errors"
	"fmt"
	"os"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/joho/godotenv"
)

func TestConcurrentCheckoutNoOverselling(t *testing.T) {
	pool := integrationTestPool(t)
	productID, keyPrefix := createIntegrationFixture(t, pool, 5)
	service := NewOrderService(pool)

	const checkoutCount = 20
	start := make(chan struct{})
	results := make(chan checkoutResult, checkoutCount)
	var waitGroup sync.WaitGroup
	for index := 0; index < checkoutCount; index++ {
		waitGroup.Add(1)
		go func(index int) {
			defer waitGroup.Done()
			<-start
			order, created, err := service.CreateOrder(context.Background(), integrationOrderInput(
				fmt.Sprintf("%s-%02d", keyPrefix, index), productID,
			))
			results <- checkoutResult{order: order, created: created, err: err}
		}(index)
	}
	close(start)
	waitGroup.Wait()
	close(results)

	succeeded, outOfStock := 0, 0
	for result := range results {
		switch {
		case result.err == nil && result.created:
			succeeded++
		case errors.Is(result.err, ErrOutOfStock):
			outOfStock++
		default:
			t.Errorf("CreateOrder() = (created=%t, err=%v), want success or ErrOutOfStock", result.created, result.err)
		}
	}
	if succeeded != 5 || outOfStock != 15 {
		t.Fatalf("checkout results: succeeded=%d out_of_stock=%d; want 5 and 15", succeeded, outOfStock)
	}

	var availableStock int
	if err := pool.QueryRow(context.Background(),
		`SELECT available_stock FROM inventory WHERE product_id = $1`, productID,
	).Scan(&availableStock); err != nil {
		t.Fatalf("read final inventory: %v", err)
	}
	if availableStock != 0 {
		t.Fatalf("available_stock = %d, want exactly 0", availableStock)
	}
}

func TestIdempotentOrderCreation(t *testing.T) {
	pool := integrationTestPool(t)
	productID, keyPrefix := createIntegrationFixture(t, pool, 5)
	service := NewOrderService(pool)
	input := integrationOrderInput(keyPrefix+"-same-key", productID)

	first, firstCreated, err := service.CreateOrder(context.Background(), input)
	if err != nil {
		t.Fatalf("first CreateOrder(): %v", err)
	}
	second, secondCreated, err := service.CreateOrder(context.Background(), input)
	if err != nil {
		t.Fatalf("second CreateOrder(): %v", err)
	}
	if !firstCreated || secondCreated {
		t.Fatalf("created flags = (%t, %t), want (true, false)", firstCreated, secondCreated)
	}
	if first.ID != second.ID || first.IdempotencyKey != second.IdempotencyKey {
		t.Fatalf("second order = (%d, %q), want original order (%d, %q)",
			second.ID, second.IdempotencyKey, first.ID, first.IdempotencyKey)
	}

	var availableStock int
	if err := pool.QueryRow(context.Background(),
		`SELECT available_stock FROM inventory WHERE product_id = $1`, productID,
	).Scan(&availableStock); err != nil {
		t.Fatalf("read final inventory: %v", err)
	}
	if availableStock != 4 {
		t.Fatalf("available_stock = %d, want 4 after one deduction", availableStock)
	}
}

func TestReservationExpiryRestoresStock(t *testing.T) {
	pool := integrationTestPool(t)
	productID, _ := createIntegrationFixture(t, pool, 10)
	service := NewReservationService(pool)

	reservations, err := service.reserveStockWithTTL(
		context.Background(),
		[]ReservationItem{{ProductID: productID, Quantity: 3}},
		"reservation-expiry-test@example.invalid",
		time.Second,
	)
	if err != nil {
		t.Fatalf("reserve stock: %v", err)
	}
	if len(reservations) != 1 {
		t.Fatalf("reservation count = %d, want 1", len(reservations))
	}

	time.Sleep(1500 * time.Millisecond)
	if err := expireReservations(context.Background(), pool); err != nil {
		t.Fatalf("expire reservations: %v", err)
	}

	var availableStock, reservedStock int
	if err := pool.QueryRow(context.Background(),
		`SELECT available_stock, reserved_stock FROM inventory WHERE product_id = $1`,
		productID,
	).Scan(&availableStock, &reservedStock); err != nil {
		t.Fatalf("read inventory after reservation expiry: %v", err)
	}
	if availableStock != 10 || reservedStock != 0 {
		t.Fatalf("inventory after expiry = (available %d, reserved %d), want (10, 0)",
			availableStock, reservedStock)
	}

	var status string
	if err := pool.QueryRow(context.Background(),
		`SELECT status FROM stock_reservations WHERE id = $1::uuid`,
		reservations[0].ReservationID,
	).Scan(&status); err != nil {
		t.Fatalf("read expired reservation status: %v", err)
	}
	if status != "EXPIRED" {
		t.Fatalf("reservation status = %q, want EXPIRED", status)
	}
}

func TestOrderCancellationRestoresStock(t *testing.T) {
	pool := integrationTestPool(t)
	productID, keyPrefix := createIntegrationFixture(t, pool, 5)
	service := NewOrderService(pool)
	input := integrationOrderInput(keyPrefix+"-cancel", productID)

	order, created, err := service.CreateOrder(context.Background(), input)
	if err != nil {
		t.Fatalf("create order: %v", err)
	}
	if !created {
		t.Fatal("CreateOrder() created = false, want true")
	}
	if order.Status != "PENDING" {
		t.Fatalf("created order status = %q, want PENDING", order.Status)
	}

	cancelled, err := service.CancelCustomerOrder(context.Background(), order.ID, input.CustomerEmail)
	if err != nil {
		t.Fatalf("cancel order: %v", err)
	}
	if cancelled.Status != "CANCELLED" {
		t.Fatalf("cancelled order status = %q, want CANCELLED", cancelled.Status)
	}

	var availableStock, reservedStock int
	if err := pool.QueryRow(context.Background(),
		`SELECT available_stock, reserved_stock FROM inventory WHERE product_id = $1`,
		productID,
	).Scan(&availableStock, &reservedStock); err != nil {
		t.Fatalf("read inventory after cancellation: %v", err)
	}
	if availableStock != 5 || reservedStock != 0 {
		t.Fatalf("inventory after cancellation = (available %d, reserved %d), want (5, 0)",
			availableStock, reservedStock)
	}

	var auditCount int
	if err := pool.QueryRow(context.Background(),
		`SELECT COUNT(*) FROM inventory_audit_logs
		 WHERE product_id = $1 AND reason = 'CUSTOMER_CANCELLED'`,
		productID,
	).Scan(&auditCount); err != nil {
		t.Fatalf("count cancellation audit entries: %v", err)
	}
	if auditCount != 1 {
		t.Fatalf("CUSTOMER_CANCELLED audit entries = %d, want 1", auditCount)
	}
}

type checkoutResult struct {
	order   Order
	created bool
	err     error
}

func integrationOrderInput(key string, productID int) CreateOrderInput {
	return CreateOrderInput{
		IdempotencyKey:  key,
		CustomerName:    "Concurrency Integration Test",
		CustomerEmail:   "concurrency-test@example.invalid",
		ShippingAddress: "Integration Test Address",
		Items:           []CreateOrderItemInput{{ProductID: productID, Quantity: 1}},
	}
}

func integrationTestPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	loadIntegrationEnv(t)

	databaseURL := os.Getenv("DATABASE_URL")
	var config *pgx.ConnConfig
	var err error
	if databaseURL != "" {
		config, err = pgx.ParseConfig(databaseURL)
	} else {
		config, err = pgx.ParseConfig("postgres://localhost:5432/pitor_db?sslmode=disable")
		if err == nil {
			if value := os.Getenv("DB_HOST"); value != "" {
				config.Host = value
			}
			if value := os.Getenv("DB_PORT"); value != "" {
				var port uint16
				_, scanErr := fmt.Sscan(value, &port)
				if scanErr != nil || port == 0 {
					t.Fatalf("invalid DB_PORT %q", value)
				}
				config.Port = port
			}
			if value := os.Getenv("DB_USER"); value != "" {
				config.User = value
			}
			if value, ok := os.LookupEnv("DB_PASSWORD"); ok {
				config.Password = value
			}
			if value := os.Getenv("DB_NAME"); value != "" {
				config.Database = value
			}
		}
	}
	if err != nil {
		t.Fatalf("parse integration database configuration: %v", err)
	}
	if config.Database != "pitor_db" {
		t.Fatalf("integration tests require database pitor_db; got %q", config.Database)
	}

	poolConfig, err := pgxpool.ParseConfig(config.ConnString())
	if err != nil {
		t.Fatalf("parse pool configuration: %v", err)
	}
	poolConfig.ConnConfig = config
	poolConfig.MaxConns = 24
	pool, err := pgxpool.NewWithConfig(context.Background(), poolConfig)
	if err != nil {
		t.Fatalf("connect to pitor_db: %v", err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		t.Fatalf("ping pitor_db: %v", err)
	}
	for _, migrationName := range []string{
		"001_init_schema.sql",
		"002_reservations.sql",
		"003_coupons.sql",
		"003_processed_webhooks.sql",
		"004_razorpay_payments.sql",
		"004_reviews_wishlist.sql",
		"005_seed_rich_catalog.sql",
		"008_order_shipping_fee.sql",
		"014_checkout_payment_methods.sql",
	} {
		migrationPath := "../../migrations/" + migrationName
		migration, err := os.ReadFile(migrationPath)
		if err != nil {
			pool.Close()
			t.Fatalf("read PostgreSQL integration test schema %s: %v", migrationPath, err)
		}
		if _, err := pool.Exec(ctx, string(migration)); err != nil {
			pool.Close()
			t.Fatalf("apply PostgreSQL integration test schema %s: %v", migrationName, err)
		}
	}
	t.Cleanup(pool.Close)
	return pool
}

func loadIntegrationEnv(t *testing.T) {
	t.Helper()
	if err := godotenv.Load("../../.env"); err == nil {
		return
	}
	if err := godotenv.Load(".env"); err == nil {
		return
	}
	t.Log("no ../../.env or .env found; using exported variables or localhost:5432/pitor_db defaults")
}

func createIntegrationFixture(t *testing.T, pool *pgxpool.Pool, stock int) (int, string) {
	t.Helper()
	ctx := context.Background()
	keyPrefix := fmt.Sprintf("integration-%d", time.Now().UnixNano())
	sku := fmt.Sprintf("TEST-%d", time.Now().UnixNano())
	var productID int
	if err := pool.QueryRow(ctx,
		`INSERT INTO products (sku, name, category, price, image_url)
		 VALUES ($1, $2, 'Integration Tests', 1.00, '') RETURNING id`,
		sku, "Concurrency Integration Test Product",
	).Scan(&productID); err != nil {
		t.Fatalf("create integration test product: %v", err)
	}
	if _, err := pool.Exec(ctx,
		`INSERT INTO inventory (product_id, available_stock) VALUES ($1, $2)`, productID, stock,
	); err != nil {
		_, _ = pool.Exec(ctx, `DELETE FROM products WHERE id = $1`, productID)
		t.Fatalf("create integration test inventory: %v", err)
	}
	t.Cleanup(func() {
		cleanupCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_, _ = pool.Exec(cleanupCtx,
			`DELETE FROM orders WHERE idempotency_key LIKE $1`, keyPrefix+"-%")
		_, _ = pool.Exec(cleanupCtx,
			`DELETE FROM inventory_audit_logs WHERE product_id = $1`, productID)
		_, _ = pool.Exec(cleanupCtx, `DELETE FROM inventory WHERE product_id = $1`, productID)
		_, _ = pool.Exec(cleanupCtx, `DELETE FROM products WHERE id = $1`, productID)
	})
	return productID, keyPrefix
}
