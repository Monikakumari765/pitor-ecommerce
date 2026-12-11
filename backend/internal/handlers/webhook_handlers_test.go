package handlers

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestVerifyWebhookSignature(t *testing.T) {
	secret := []byte("test-secret")
	body := []byte(`{"event_id":"evt_1","order_id":123,"event_type":"payment.succeeded"}`)
	signature := signWebhookBody(secret, body)

	if !verifyWebhookSignature(secret, body, signature) {
		t.Fatal("verifyWebhookSignature() rejected a valid signature")
	}
	if verifyWebhookSignature(secret, []byte(`{"event_id":"evt_2"}`), signature) {
		t.Fatal("verifyWebhookSignature() accepted a signature for a different body")
	}
	if verifyWebhookSignature(secret, body, "not-a-signature") {
		t.Fatal("verifyWebhookSignature() accepted an invalid signature")
	}
}

func TestPaymentWebhookRejectsInvalidSignature(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	NewWebhookHandlers(nil, "test-secret").RegisterRoutes(router)

	request := httptest.NewRequest(http.MethodPost, "/api/webhooks/payment", strings.NewReader(`{}`))
	request.Header.Set("X-Pitor-Signature", "invalid")
	response := httptest.NewRecorder()
	router.ServeHTTP(response, request)

	if response.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want %d", response.Code, http.StatusUnauthorized)
	}
}

func TestPaymentWebhookRejectsInvalidEventAfterSignatureVerification(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	handler := NewWebhookHandlers(nil, "test-secret")
	router.POST("/api/webhooks/payment", handler.HandlePaymentWebhook)

	body := []byte(`{}`)
	request := httptest.NewRequest(http.MethodPost, "/api/webhooks/payment", strings.NewReader(string(body)))
	request.Header.Set("X-Pitor-Signature", signWebhookBody([]byte("test-secret"), body))
	response := httptest.NewRecorder()
	router.ServeHTTP(response, request)

	if response.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d", response.Code, http.StatusBadRequest)
	}
}
