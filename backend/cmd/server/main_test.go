package main

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestAllowedOriginsIncludesViteHostsByDefault(t *testing.T) {
	t.Setenv("ALLOWED_ORIGINS", "")

	origins := allowedOrigins()
	allowed := make(map[string]bool, len(origins))
	for _, origin := range origins {
		allowed[origin] = true
	}

	for _, origin := range []string{
		"http://localhost:5173",
		"http://127.0.0.1:5173",
	} {
		if !allowed[origin] {
			t.Errorf("allowedOrigins() does not include %q", origin)
		}
	}
}

func TestLimitAPIRoutes(t *testing.T) {
	router := gin.New()
	if err := router.SetTrustedProxies(nil); err != nil {
		t.Fatal(err)
	}
	router.Use(limitAPIRoutes())
	ok := func(c *gin.Context) { c.Status(http.StatusNoContent) }
	router.POST("/api/auth/login", ok)
	router.POST("/api/auth/register", ok)
	router.POST("/api/orders", ok)
	router.GET("/api/orders", ok)
	router.GET("/api/products", ok)
	router.GET("/api/admin/analytics", ok)

	request := func(method, path, ip string, expected int) {
		t.Helper()
		req := httptest.NewRequest(method, path, nil)
		req.RemoteAddr = ip
		req.Header.Set("X-Forwarded-For", "192.0.2.99")
		response := httptest.NewRecorder()
		router.ServeHTTP(response, req)
		if response.Code != expected {
			t.Fatalf("%s %s from %s returned %d, want %d", method, path, ip, response.Code, expected)
		}
		if expected == http.StatusTooManyRequests && response.Body.String() != `{"error":"rate limit exceeded, please try again shortly"}` {
			t.Fatalf("unexpected rate limit response: %s", response.Body.String())
		}
	}

	const client = "192.0.2.10:12345"
	for _, path := range []string{"/api/auth/login", "/api/auth/register", "/api/orders"} {
		for i := 0; i < 5; i++ {
			request(http.MethodPost, path, client, http.StatusNoContent)
		}
		request(http.MethodPost, path, client, http.StatusTooManyRequests)
		request(http.MethodPost, path, "192.0.2.11:12345", http.StatusNoContent)
	}
	request(http.MethodGet, "/api/orders", client, http.StatusNoContent)
	for i := 0; i < 59; i++ {
		request(http.MethodGet, "/api/products", client, http.StatusNoContent)
	}
	request(http.MethodGet, "/api/products", client, http.StatusTooManyRequests)
	request(http.MethodGet, "/api/admin/analytics", client, http.StatusNoContent)
}
