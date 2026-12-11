package services

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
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
	t.Cleanup(pool.Close)
	return pool
}

func loadIntegrationEnv(t *testing.T) {
	t.Helper()
	_, testFile, _, ok := runtime.Caller(0)
	if !ok {
		return
	}
	backendEnv := filepath.Clean(filepath.Join(filepath.Dir(testFile), "../../../backend/.env"))
	rootEnv := filepath.Clean(filepath.Join(filepath.Dir(testFile), "../../../.env"))
	for _, path := range []string{backendEnv, rootEnv} {
		if _, err := os.Stat(path); err == nil {
			if err := godotenv.Load(path); err != nil {
				t.Fatalf("load integration environment %s: %v", path, err)
			}
			return
		}
	}
	if strings.TrimSpace(os.Getenv("DATABASE_URL")) == "" && os.Getenv("DB_NAME") == "" {
		t.Log("no local .env found; using localhost:5432/pitor_db defaults")
	}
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
