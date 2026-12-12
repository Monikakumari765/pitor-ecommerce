package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"pitor/backend/internal/services"
)

func TestResolveRazorpayMode(t *testing.T) {
	tests := []struct {
		name string
		cfg  RazorpayConfig
		want string
		err  bool
	}{
		{
			name: "mock credentials keep mock mode",
			cfg: RazorpayConfig{
				Mode:      "mock",
				KeyID:     "rzp_test_mock_pitor_12345",
				KeySecret: "mock_secret_key_987654321",
			},
			want: "mock",
		},
		{
			name: "real keys automatically enable live mode",
			cfg: RazorpayConfig{
				Mode:      "mock",
				KeyID:     "rzp_test_realkey123",
				KeySecret: "razorpay-test-secret",
			},
			want: "live",
		},
		{
			name: "live requires credentials",
			cfg:  RazorpayConfig{Mode: "live"},
			err:  true,
		},
		{
			name: "unknown mode rejected",
			cfg:  RazorpayConfig{Mode: "other"},
			err:  true,
		},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			got, err := resolveRazorpayMode(test.cfg)
			if (err != nil) != test.err {
				t.Fatalf("resolveRazorpayMode() error = %v, want error %t", err, test.err)
			}
			if err == nil && got != test.want {
				t.Fatalf("resolveRazorpayMode() = %q, want %q", got, test.want)
			}
		})
	}
}

func TestVerifyRazorpayPaymentSignature(t *testing.T) {
	secret := []byte("test-secret")
	orderID := "order_mock_123"
	paymentID := "pay_mock_456"
	signature := signRazorpayPayment(secret, orderID, paymentID)

	if !verifyRazorpayPaymentSignature(secret, orderID, paymentID, signature) {
		t.Fatal("verifyRazorpayPaymentSignature() rejected a valid signature")
	}
	if verifyRazorpayPaymentSignature(secret, orderID, "pay_mock_other", signature) {
		t.Fatal("verifyRazorpayPaymentSignature() accepted a mismatched payment ID")
	}
	if verifyRazorpayPaymentSignature(secret, orderID, paymentID, "invalid") {
		t.Fatal("verifyRazorpayPaymentSignature() accepted an invalid signature")
	}
}

func TestMockAuthorizeUnavailableInLiveMode(t *testing.T) {
	gin.SetMode(gin.TestMode)
	handler, err := NewRazorpayHandlers(nil, RazorpayConfig{
		Mode:      "live",
		KeyID:     "rzp_test_realkey123",
		KeySecret: "razorpay-test-secret",
	})
	if err != nil {
		t.Fatalf("create Razorpay handler: %v", err)
	}
	router := gin.New()
	handler.RegisterRoutes(router)

	request := httptest.NewRequest(http.MethodPost, "/api/payments/razorpay/mock-authorize",
		strings.NewReader(`{"razorpay_order_id":"order_123","status":"success"}`))
	t.Setenv("JWT_SECRET", "razorpay-test-auth-secret")
	token, err := signAuthToken(AuthUser{ID: 1, Role: "CUSTOMER"})
	if err != nil {
		t.Fatal(err)
	}
	request.Header.Set("Authorization", "Bearer "+token)
	response := httptest.NewRecorder()
	router.ServeHTTP(response, request)
	if response.Code != http.StatusNotFound {
		t.Fatalf("status = %d, want %d", response.Code, http.StatusNotFound)
	}
}

func TestRazorpayCreateOrderRejectsInvalidOrderID(t *testing.T) {
	gin.SetMode(gin.TestMode)
	handler, err := NewRazorpayHandlers(nil, RazorpayConfig{
		Mode:      "mock",
		KeyID:     "rzp_test_mock_pitor_12345",
		KeySecret: "mock_secret_key",
	})
	if err != nil {
		t.Fatalf("create Razorpay handler: %v", err)
	}
	router := gin.New()
	handler.RegisterRoutes(router)

	request := httptest.NewRequest(http.MethodPost, "/api/payments/razorpay/create-order",
		strings.NewReader(`{"order_id":0}`))
	t.Setenv("JWT_SECRET", "razorpay-test-auth-secret")
	token, err := signAuthToken(AuthUser{ID: 1, Role: "CUSTOMER"})
	if err != nil {
		t.Fatal(err)
	}
	request.Header.Set("Authorization", "Bearer "+token)
	response := httptest.NewRecorder()
	router.ServeHTTP(response, request)
	if response.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d", response.Code, http.StatusBadRequest)
	}
}

type razorpayTestTransport func(*http.Request) (*http.Response, error)

func (transport razorpayTestTransport) RoundTrip(request *http.Request) (*http.Response, error) {
	return transport(request)
}

func TestCreateLiveRazorpayOrder(t *testing.T) {
	const keyID, secret = "rzp_test_realkey123", "razorpay-test-secret"
	handler, err := NewRazorpayHandlers(nil, RazorpayConfig{
		Mode: "mock", KeyID: keyID, KeySecret: secret,
	})
	if err != nil {
		t.Fatal(err)
	}
	handler.client.Transport = razorpayTestTransport(func(request *http.Request) (*http.Response, error) {
		if request.Method != http.MethodPost || request.URL.String() != razorpayOrdersURL {
			t.Fatalf("unexpected provider request: %s %s", request.Method, request.URL)
		}
		if id, password, ok := request.BasicAuth(); !ok || id != keyID || password != secret {
			t.Fatal("provider request did not authenticate with the configured credentials")
		}
		var body struct {
			Amount   int64
			Currency string
			Receipt  string
		}
		if err := json.NewDecoder(request.Body).Decode(&body); err != nil {
			t.Fatal(err)
		}
		if body.Amount != 7999 || body.Currency != "INR" || body.Receipt != "pitor-123" {
			t.Fatalf("unexpected provider payload: %+v", body)
		}
		return &http.Response{
			StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(`{"id":"order_provider123"}`)),
		}, nil
	})

	providerOrder, err := handler.createLiveOrder(context.Background(), 123, 7999)
	if err != nil || providerOrder != "order_provider123" {
		t.Fatalf("createLiveOrder() = %q, %v", providerOrder, err)
	}
}

func TestConfirmLiveRazorpayPayment(t *testing.T) {
	handler, err := NewRazorpayHandlers(nil, RazorpayConfig{
		Mode: "live", KeyID: "rzp_test_realkey123", KeySecret: "razorpay-test-secret",
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, test := range []struct {
		name     string
		response string
		wantErr  error
	}{
		{"captured", `{"id":"pay_provider123","order_id":"order_provider123","amount":7999,"currency":"INR","status":"captured"}`, nil},
		{"authorized", `{"id":"pay_provider123","order_id":"order_provider123","amount":7999,"currency":"INR","status":"authorized"}`, errRazorpayNotCaptured},
		{"wrong amount", `{"id":"pay_provider123","order_id":"order_provider123","amount":1,"currency":"INR","status":"captured"}`, services.ErrRazorpayOrderMismatch},
	} {
		t.Run(test.name, func(t *testing.T) {
			handler.client.Transport = razorpayTestTransport(func(request *http.Request) (*http.Response, error) {
				if request.Method != http.MethodGet || request.URL.String() != razorpayPaymentsURL+"pay_provider123" {
					t.Fatalf("unexpected provider request: %s %s", request.Method, request.URL)
				}
				return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(test.response))}, nil
			})
			err := handler.confirmLivePayment(context.Background(), "order_provider123", "pay_provider123", 7999)
			if !errors.Is(err, test.wantErr) {
				t.Fatalf("confirmLivePayment() error = %v, want %v", err, test.wantErr)
			}
		})
	}
}
