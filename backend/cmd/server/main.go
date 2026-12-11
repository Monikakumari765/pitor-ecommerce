package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"runtime"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
	"github.com/joho/godotenv"
	"pitor/backend/internal/config"
	"pitor/backend/internal/handlers"
)

func main() {
	if err := loadEnvironment(); err != nil {
		log.Fatalf("load environment: %v", err)
	}

	ctx := context.Background()
	pool, err := config.ConnectDB(ctx)
	if err != nil {
		log.Fatalf("initialize database: %v", err)
	}
	defer pool.Close()

	router := gin.Default()
	router.Use(cors.New(cors.Config{
		AllowOrigins: []string{"http://localhost:5173"},
		AllowMethods: []string{
			http.MethodGet,
			http.MethodPost,
			http.MethodPatch,
			http.MethodOptions,
		},
		AllowHeaders: []string{
			"Origin",
			"Content-Type",
			"Accept",
			"Authorization",
			"Idempotency-Key",
		},
	}))

	handlers.NewAuthHandlers(pool).RegisterRoutes(router)
	handlers.NewAPIHandlers(pool).RegisterRoutes(router)

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	if err := router.Run(":" + port); err != nil {
		log.Fatalf("start HTTP server: %v", err)
	}
}

func loadEnvironment() error {
	envPaths := []string{filepath.Join("backend", ".env"), ".env"}
	if _, currentFile, _, ok := runtime.Caller(0); ok {
		envPaths = append(envPaths, filepath.Join(filepath.Dir(currentFile), "..", "..", ".env"))
	}

	for _, envPath := range envPaths {
		if _, err := os.Stat(envPath); errors.Is(err, os.ErrNotExist) {
			continue
		} else if err != nil {
			return err
		}
		if err := godotenv.Load(envPath); err != nil {
			return err
		}
		return nil
	}
	return nil
}
