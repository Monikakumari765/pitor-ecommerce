package config

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"
)

func ConnectDB(ctx context.Context) (*pgxpool.Pool, error) {
	poolConfig, err := buildPoolConfig()
	if err != nil {
		return nil, err
	}

	pool, err := pgxpool.NewWithConfig(ctx, poolConfig)
	if err != nil {
		return nil, fmt.Errorf("create PostgreSQL connection pool: %w", err)
	}

	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("connect to PostgreSQL: %w", err)
	}

	if err := runMigrations(ctx, pool); err != nil {
		pool.Close()
		return nil, err
	}

	return pool, nil
}

func buildPoolConfig() (*pgxpool.Config, error) {
	databaseURL := os.Getenv("DATABASE_URL")
	host := os.Getenv("DB_HOST")
	port := os.Getenv("DB_PORT")
	user := os.Getenv("DB_USER")
	password, passwordSet := os.LookupEnv("DB_PASSWORD")
	database := os.Getenv("DB_NAME")

	if host != "" || port != "" || user != "" || database != "" {
		if host == "" || port == "" || user == "" || !passwordSet || database == "" {
			return nil, errors.New("DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, and DB_NAME must all be set together")
		}

		portNumber, err := strconv.ParseUint(port, 10, 16)
		if err != nil || portNumber == 0 {
			return nil, fmt.Errorf("DB_PORT must be a valid port number: %q", port)
		}

		cfg, err := pgxpool.ParseConfig("postgres://localhost:5432/pitor_db?sslmode=disable")
		if err != nil {
			return nil, fmt.Errorf("parse PostgreSQL connection defaults: %w", err)
		}
		cfg.ConnConfig.Host = host
		cfg.ConnConfig.Port = uint16(portNumber)
		cfg.ConnConfig.User = user
		cfg.ConnConfig.Password = password
		cfg.ConnConfig.Database = database
		return cfg, nil
	}

	if databaseURL == "" {
		return nil, errors.New("set DATABASE_URL or all of DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, and DB_NAME")
	}
	cfg, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return nil, fmt.Errorf("parse DATABASE_URL: %w", err)
	}
	if password, ok := os.LookupEnv("DB_PASSWORD"); ok {
		cfg.ConnConfig.Password = password
	}
	return cfg, nil
}

func runMigrations(ctx context.Context, pool *pgxpool.Pool) error {
	for _, migration := range []string{
		"001_init_schema.sql",
		"002_reservations.sql",
		"003_coupons.sql",
		"003_processed_webhooks.sql",
		"004_razorpay_payments.sql",
		"004_reviews_wishlist.sql",
		"005_seed_rich_catalog.sql",
		"006_zones_addresses.sql",
		"007_firebase_users.sql",
		"008_order_shipping_fee.sql",
		"009_boutique_catalog.sql",
		"010_product_requests.sql",
		"011_product_card_metadata.sql",
		"012_catalog_sample_ratings.sql",
		"013_catalog_review_profiles.sql",
		"014_checkout_payment_methods.sql",
		"015_google_profile_photo.sql",
	} {
		if err := runMigration(ctx, pool, migration); err != nil {
			return err
		}
	}
	return nil
}

func runMigration(ctx context.Context, pool *pgxpool.Pool, migration string) error {
	migrationPaths := []string{
		filepath.Join("migrations", migration),
		filepath.Join("backend", "migrations", migration),
	}
	if _, currentFile, _, ok := runtime.Caller(0); ok {
		migrationPaths = append(migrationPaths, filepath.Join(
			filepath.Dir(currentFile), "..", "..", "migrations", migration,
		))
	}

	var migrationSQL []byte
	var migrationPath string
	var readErr error
	for _, path := range migrationPaths {
		migrationPath = path
		migrationSQL, readErr = os.ReadFile(path)
		if readErr == nil {
			break
		}
		if !errors.Is(readErr, os.ErrNotExist) {
			return migrationReadError(path, readErr)
		}
	}
	if readErr != nil {
		return migrationReadError(migrationPath, readErr)
	}

	tx, err := pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin database migration %s: %w", migration, err)
	}
	defer tx.Rollback(context.Background())

	for _, statement := range strings.Split(string(migrationSQL), ";") {
		statement = strings.TrimSpace(statement)
		if statement == "" {
			continue
		}
		if _, err := tx.Exec(ctx, statement); err != nil {
			return fmt.Errorf("run database migration %s: %w", migration, err)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit database migration %s: %w", migration, err)
	}
	return nil
}

func migrationReadError(path string, err error) error {
	return fmt.Errorf("read database migration %s: %w", path, err)
}
