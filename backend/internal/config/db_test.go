package config

import (
	"os"
	"testing"
)

func TestBuildPoolConfigFromIndividualVariables(t *testing.T) {
	t.Setenv("DATABASE_URL", "")
	t.Setenv("DB_HOST", "db.example")
	t.Setenv("DB_PORT", "5433")
	t.Setenv("DB_USER", "store_user")
	t.Setenv("DB_PASSWORD", "p@ss:/?#% word")
	t.Setenv("DB_NAME", "store")

	cfg, err := buildPoolConfig()
	if err != nil {
		t.Fatalf("buildPoolConfig() error = %v", err)
	}

	if cfg.ConnConfig.Host != "db.example" ||
		cfg.ConnConfig.Port != 5433 ||
		cfg.ConnConfig.User != "store_user" ||
		cfg.ConnConfig.Password != "p@ss:/?#% word" ||
		cfg.ConnConfig.Database != "store" {
		t.Fatalf("unexpected connection configuration: %+v", cfg.ConnConfig)
	}
}

func TestBuildPoolConfigFromDatabaseURL(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://url_user:url_password@db.example:5432/store?sslmode=disable")
	t.Setenv("DB_HOST", "")
	t.Setenv("DB_PORT", "")
	t.Setenv("DB_USER", "")
	t.Setenv("DB_NAME", "")
	unsetEnv(t, "DB_PASSWORD")

	cfg, err := buildPoolConfig()
	if err != nil {
		t.Fatalf("buildPoolConfig() error = %v", err)
	}
	if cfg.ConnConfig.Host != "db.example" ||
		cfg.ConnConfig.User != "url_user" ||
		cfg.ConnConfig.Password != "url_password" ||
		cfg.ConnConfig.Database != "store" {
		t.Fatal("connection configuration does not match DATABASE_URL")
	}
}

func TestBuildPoolConfigRejectsPartialVariables(t *testing.T) {
	t.Setenv("DATABASE_URL", "")
	t.Setenv("DB_HOST", "localhost")
	t.Setenv("DB_PORT", "")
	t.Setenv("DB_USER", "")
	t.Setenv("DB_PASSWORD", "")
	t.Setenv("DB_NAME", "")

	if _, err := buildPoolConfig(); err == nil {
		t.Fatal("buildPoolConfig() error = nil, want missing-variable error")
	}
}

func unsetEnv(t *testing.T, key string) {
	t.Helper()
	value, wasSet := os.LookupEnv(key)
	if err := os.Unsetenv(key); err != nil {
		t.Fatalf("unset %s: %v", key, err)
	}
	t.Cleanup(func() {
		if wasSet {
			_ = os.Setenv(key, value)
		} else {
			_ = os.Unsetenv(key)
		}
	})
}
