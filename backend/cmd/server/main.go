package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"time"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
	"github.com/joho/godotenv"
	"pitor/backend/internal/config"
	"pitor/backend/internal/handlers"
	"pitor/backend/internal/middleware"
	"pitor/backend/internal/services"
)

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

func run() error {
	if err := loadEnvironment(); err != nil {
		return fmt.Errorf("load environment: %w", err)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	pool, err := config.ConnectDB(ctx)
	if err != nil {
		return fmt.Errorf("initialize database: %w", err)
	}
	defer pool.Close()
	reaperDone := make(chan struct{})
	go func() {
		defer close(reaperDone)
		services.StartReservationReaper(ctx, pool)
	}()
	defer func() {
		stop()
		<-reaperDone
	}()

	router := gin.Default()
	router.RemoteIPHeaders = []string{"X-Forwarded-For"}
	proxies := strings.FieldsFunc(os.Getenv("TRUSTED_PROXY_CIDRS"), func(r rune) bool {
		return r == ',' || r == ' ' || r == '\t' || r == '\n'
	})
	if err := router.SetTrustedProxies(proxies); err != nil {
		return fmt.Errorf("configure trusted proxies: %w", err)
	}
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
			handlers.ProductRequestBrowserKeyHeader,
		},
	}))
	router.Use(limitAPIRoutes())

	router.GET("/health", func(c *gin.Context) {
		pingContext, cancel := context.WithTimeout(c.Request.Context(), 2*time.Second)
		defer cancel()
		if err := pool.Ping(pingContext); err != nil {
			c.JSON(http.StatusServiceUnavailable, gin.H{"status": "error", "database": "disconnected"})
			return
		}
		c.JSON(http.StatusOK, gin.H{"status": "ok", "database": "connected"})
	})

	authHandlers := handlers.NewAuthHandlers(pool)
	router.Use(middleware.WithFirebaseAuth(authHandlers.AuthenticateFirebaseBearer))
	authHandlers.RegisterRoutes(router)
	eventBroker := services.NewEventBroker()
	handlers.NewSocialHandlers(pool).RegisterRoutes(router)
	handlers.NewDeliveryHandlers(pool).RegisterRoutes(router)
	handlers.RegisterProductRequestRoutes(router, pool)
	handlers.NewCouponHandlers(pool).RegisterRoutes(router)
	webhookHandlers := handlers.NewWebhookHandlers(pool, os.Getenv("WEBHOOK_SECRET"), eventBroker)
	webhookHandlers.RegisterRoutes(router)
	razorpayHandlers, err := handlers.NewRazorpayHandlers(pool, handlers.RazorpayConfig{
		Mode:      os.Getenv("PAYMENT_MODE"),
		KeyID:     os.Getenv("RAZORPAY_KEY_ID"),
		KeySecret: os.Getenv("RAZORPAY_KEY_SECRET"),
	}, eventBroker)
	if err != nil {
		return fmt.Errorf("configure Razorpay payments: %w", err)
	}
	log.Printf("Razorpay payment mode: %s", razorpayHandlers.Mode())
	handlers.NewAPIHandlers(pool, eventBroker).RegisterRoutes(router, razorpayHandlers)
	razorpayHandlers.RegisterRoutes(router)
	if razorpayHandlers.Mode() == "mock" {
		webhookHandlers.RegisterSimulationRoute(router)
	}
	handlers.NewSSEHandler(eventBroker).RegisterRoutes(router)

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	server := &http.Server{Addr: ":" + port, Handler: router}
	serverErrors := make(chan error, 1)
	go func() {
		if err := server.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
			serverErrors <- err
		}
	}()

	select {
	case <-ctx.Done():
	case err := <-serverErrors:
		return fmt.Errorf("start HTTP server: %w", err)
	}

	shutdownContext, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := server.Shutdown(shutdownContext); err != nil {
		return fmt.Errorf("shut down HTTP server: %w", err)
	}
	return nil
}

func limitAPIRoutes() gin.HandlerFunc {
	standard := middleware.RateLimitMiddleware(60.0/60, 60)
	strict := map[string]gin.HandlerFunc{
		"/api/auth/login":         middleware.RateLimitMiddleware(5.0/60, 5),
		"/api/auth/register":      middleware.RateLimitMiddleware(5.0/60, 5),
		"/api/auth/firebase":      middleware.RateLimitMiddleware(5.0/60, 5),
		"/api/auth/firebase/link": middleware.RateLimitMiddleware(5.0/60, 5),
		"/api/orders":             middleware.RateLimitMiddleware(5.0/60, 5),
		"/api/product-requests":   middleware.RateLimitMiddleware(10.0/60, 10),
	}
	return func(c *gin.Context) {
		path := c.FullPath()
		if c.Request.Method == http.MethodPost {
			if limit := strict[path]; limit != nil {
				limit(c)
				return
			}
		}
		if strings.HasPrefix(path, "/api/") &&
			!strings.HasPrefix(path, "/api/admin/") && !strings.HasPrefix(path, "/api/webhooks/") {
			standard(c)
			return
		}
		c.Next()
	}
}

func allowedOrigins() []string {
	origins := os.Getenv("ALLOWED_ORIGINS")
	if strings.TrimSpace(origins) == "" {
		origins = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000"
	}

	allowed := make([]string, 0)
	for _, origin := range strings.Split(origins, ",") {
		if origin = strings.TrimSpace(origin); origin != "" {
			allowed = append(allowed, origin)
		}
	}
	if len(allowed) == 0 {
		allowed = []string{"http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:3000"}
	}
	if os.Getenv("RENDER_EXTERNAL_HOSTNAME") == "pitor-ecommerce.onrender.com" {
		// Vercel forwards the browser's Origin on storefront write requests.
		allowed = append(allowed,
			"https://frontend-ropi.vercel.app",
			"https://frontend-ropi-git-main-monika-kumari-s-projects1.vercel.app",
		)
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
