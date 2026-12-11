package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"time"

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
		AllowOrigins: allowedOrigins(),
		AllowMethods: []string{
			http.MethodGet,
			http.MethodPost,
			http.MethodPut,
			http.MethodPatch,
			http.MethodDelete,
			http.MethodOptions,
		},
		AllowHeaders: []string{
			"Origin",
			"Content-Type",
			"Authorization",
			"Idempotency-Key",
		},
	}))

	router.GET("/health", func(c *gin.Context) {
		pingContext, cancel := context.WithTimeout(c.Request.Context(), 2*time.Second)
		defer cancel()
		if err := pool.Ping(pingContext); err != nil {
			c.JSON(http.StatusServiceUnavailable, gin.H{"status": "error", "database": "disconnected"})
			return
		}
		c.JSON(http.StatusOK, gin.H{"status": "ok", "database": "connected"})
	})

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

func allowedOrigins() []string {
	origins := os.Getenv("ALLOWED_ORIGINS")
	if strings.TrimSpace(origins) == "" {
		origins = "http://localhost:5173,http://localhost:3000"
	}

	allowed := make([]string, 0)
	for _, origin := range strings.Split(origins, ",") {
		if origin = strings.TrimSpace(origin); origin != "" {
			allowed = append(allowed, origin)
		}
	}
	if len(allowed) == 0 {
		return []string{"http://localhost:5173", "http://localhost:3000"}
	}
	return allowed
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
