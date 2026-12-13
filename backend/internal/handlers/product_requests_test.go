package handlers

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestProductRequestBrowserAccessAndValidation(t *testing.T) {
	t.Setenv("JWT_SECRET", "test-only-secret")
	router := gin.New()
	RegisterProductRequestRoutes(router, nil)
	validKey := strings.Repeat("7a", 32)

	tests := []struct {
		name, method, key, bearer, body string
		status                          int
	}{
		{name: "history requires an owner", method: http.MethodGet, status: http.StatusUnauthorized},
		{name: "browser key must be valid hex", method: http.MethodGet, key: strings.Repeat("zz", 32), status: http.StatusUnauthorized},
		{name: "invalid bearer cannot fall back to browser", method: http.MethodGet, key: validKey, bearer: "Bearer invalid", status: http.StatusUnauthorized},
		{name: "submission requires an owner", method: http.MethodPost, body: "{}", status: http.StatusUnauthorized},
		{name: "blank product name", method: http.MethodPost, key: validKey, body: `{"product_name":"   ","category":"Other","contact_email":"guest@example.test"}`, status: http.StatusBadRequest},
		{name: "invalid UUID", method: http.MethodPost, key: validKey, body: `{"id":"invalid","product_name":"Bowl","category":"Home & Living","contact_email":"guest@example.test"}`, status: http.StatusBadRequest},
		{name: "invalid category", method: http.MethodPost, key: validKey, body: `{"product_name":"Bowl","category":"Unknown","contact_email":"guest@example.test"}`, status: http.StatusBadRequest},
		{name: "invalid budget", method: http.MethodPost, key: validKey, body: `{"product_name":"Bowl","category":"Home & Living","max_budget":100.001,"contact_email":"guest@example.test"}`, status: http.StatusBadRequest},
		{name: "invalid contact email", method: http.MethodPost, key: validKey, body: `{"product_name":"Bowl","category":"Home & Living","contact_email":"Guest <guest@example.test>"}`, status: http.StatusBadRequest},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			request := httptest.NewRequest(tt.method, "/api/product-requests", strings.NewReader(tt.body))
			request.Header.Set("Content-Type", "application/json")
			request.Header.Set(ProductRequestBrowserKeyHeader, tt.key)
			request.Header.Set("Authorization", tt.bearer)
			response := httptest.NewRecorder()
			router.ServeHTTP(response, request)
			if response.Code != tt.status {
				t.Fatalf("got %d, want %d: %s", response.Code, tt.status, response.Body.String())
			}
			if got := response.Header().Get("Cache-Control"); got != "private, no-store" {
				t.Fatalf("unexpected cache control: %q", got)
			}
		})
	}
}
