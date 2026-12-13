package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
	"pitor/backend/internal/middleware"
)

func TestFirebaseBearerCheckout(t *testing.T) {
	databaseURL := os.Getenv("PITOR_FIREBASE_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("PITOR_FIREBASE_TEST_DATABASE_URL must point to a migrated test database")
	}
	t.Setenv("FIREBASE_PROJECT_ID", defaultFirebaseProject)
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()

	now := time.Now()
	email := fmt.Sprintf("firebase-checkout-%d@example.test", now.UnixNano())
	var productID int
	err = pool.QueryRow(ctx,
		`INSERT INTO products (sku, name, category, price, image_url) VALUES ($1, 'Checkout test shirt', 'Tests', 648, '') RETURNING id`,
		fmt.Sprintf("FIREBASE-CHECKOUT-%d", now.UnixNano()),
	).Scan(&productID)
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		_, _ = pool.Exec(ctx, "DELETE FROM orders WHERE customer_email = $1", email)
		_, _ = pool.Exec(ctx, "DELETE FROM inventory_audit_logs WHERE product_id = $1", productID)
		_, _ = pool.Exec(ctx, "DELETE FROM inventory WHERE product_id = $1", productID)
		_, _ = pool.Exec(ctx, "DELETE FROM products WHERE id = $1", productID)
		_, _ = pool.Exec(ctx, "DELETE FROM users WHERE email = $1", email)
	}()
	if _, err := pool.Exec(ctx, "INSERT INTO inventory (product_id, available_stock) VALUES ($1, 2)", productID); err != nil {
		t.Fatal(err)
	}

	gin.SetMode(gin.TestMode)
	router := gin.New()
	auth := NewAuthHandlers(pool)
	key := firebaseTestSigner(t)
	auth.firebaseTokens.client.Transport = firebaseTestTransport(func(*http.Request) (*http.Response, error) {
		return firebaseTestKeyResponse(key), nil
	})
	router.Use(middleware.WithFirebaseAuth(auth.AuthenticateFirebaseBearer))
	payments, err := NewRazorpayHandlers(pool, RazorpayConfig{Mode: "mock"})
	if err != nil {
		t.Fatal(err)
	}
	payments.RegisterRoutes(router)
	NewAPIHandlers(pool).RegisterRoutes(router, payments)
	RegisterProductRequestRoutes(router, pool)

	claims := firebaseTestClaims()
	claims.Email = email
	claims.Subject = fmt.Sprintf("checkout-firebase-uid-%d", now.UnixNano())
	token := signedFirebaseTestToken(t, key, "test-key", claims)
	post := func(method, path, bearer, idempotencyKey string, payload any, status int) *httptest.ResponseRecorder {
		t.Helper()
		var body bytes.Buffer
		if payload != nil {
			if err := json.NewEncoder(&body).Encode(payload); err != nil {
				t.Fatal(err)
			}
		}
		req := httptest.NewRequest(method, path, &body)
		req.Header.Set("Content-Type", "application/json")
		if bearer != "" {
			req.Header.Set("Authorization", "Bearer "+bearer)
		}
		if idempotencyKey != "" {
			req.Header.Set("Idempotency-Key", idempotencyKey)
		}
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		if rec.Code != status {
			t.Fatalf("%s %s returned %d, want %d: %s", method, path, rec.Code, status, rec.Body)
		}
		return rec
	}

	orderID := fmt.Sprintf("order_Pitor%d_ABCDEFGH", now.UnixMilli())
	registration := mockCheckoutRegistration{RazorpayOrderID: orderID, Amount: 64800, Currency: "INR"}
	rec := post(http.MethodPost, "/api/payments/mock-order", token, "", registration, http.StatusOK)
	var registered mockCheckoutPayment
	if err := json.Unmarshal(rec.Body.Bytes(), &registered); err != nil || registered.Registration == "" {
		t.Fatalf("invalid registration response: %s (%v)", rec.Body, err)
	}

	registered.RazorpayPaymentID = "pay_PitorABCDEFGH"
	order := map[string]any{
		"customer_name": "Google Checkout Tester", "customer_email": email, "firebaseUid": claims.Subject,
		"shipping_address": map[string]string{"address": "1 Test Lane", "city": "Indore", "postal_code": "452001"},
		"items":            []map[string]int{{"product_id": productID, "quantity": 1}},
		"payment_method":   "upi", "mock_payment": registered,
	}
	post(http.MethodPost, "/api/orders", "", orderID, order, http.StatusUnauthorized)
	order["firebaseUid"] = "another-user"
	post(http.MethodPost, "/api/orders", token, orderID, order, http.StatusForbidden)
	order["firebaseUid"] = claims.Subject
	post(http.MethodPost, "/api/orders", token, orderID, order, http.StatusCreated)
	rec = post(http.MethodGet, "/api/orders?scope=mine", token, "", nil, http.StatusOK)
	if !strings.Contains(rec.Body.String(), orderID) {
		t.Fatalf("Google account history is missing its order: %s", rec.Body)
	}
	post(http.MethodGet, "/api/product-requests", token, "", nil, http.StatusOK)
	post(http.MethodGet, "/api/orders?scope=mine", "", "", nil, http.StatusUnauthorized)
	post(http.MethodGet, "/api/orders", token, "", nil, http.StatusForbidden)
}
