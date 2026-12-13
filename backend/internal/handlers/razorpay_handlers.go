package handlers

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"pitor/backend/internal/middleware"
	"pitor/backend/internal/services"
)

const (
	razorpayOrdersURL     = "https://api.razorpay.com/v1/orders"
	razorpayPaymentsURL   = "https://api.razorpay.com/v1/payments/"
	mockRazorpayKeyID     = "rzp_test_mock_pitor_12345"
	mockRazorpayKeySecret = "mock_secret_key_987654321"
)

var (
	errRazorpayNotConfigured = errors.New("Razorpay payment configuration is incomplete")
	errMockModeOnly          = errors.New("mock authorization is available only in mock mode")
	errRazorpayProvider      = errors.New("Razorpay provider request failed")
	errRazorpayNotCaptured   = errors.New("Razorpay payment has not been captured")
	mockCheckoutOrderID      = regexp.MustCompile(`^order_Pitor[0-9]{13}(_[A-Z0-9]{8})?$`)
	mockCheckoutPaymentID    = regexp.MustCompile(`^pay_Pitor[A-Z0-9]{8}$`)
)

type RazorpayConfig struct {
	Mode      string
	KeyID     string
	KeySecret string
}

type RazorpayHandlers struct {
	pool           *pgxpool.Pool
	paymentService *services.RazorpayPaymentService
	webhookService *services.PaymentWebhookService
	mode           string
	keyID          string
	keySecret      []byte
	client         *http.Client
	ordersURL      string
}

type RazorpayOrderResponse struct {
	RazorpayOrderID string `json:"razorpay_order_id"`
	Amount          int64  `json:"amount"`
	Currency        string `json:"currency"`
	KeyID           string `json:"key_id"`
	Mode            string `json:"mode"`
}

type createRazorpayOrderRequest struct {
	OrderID int `json:"order_id"`
}

type mockCheckoutRegistration struct {
	RazorpayOrderID string `json:"razorpay_order_id"`
	Amount          int64  `json:"amount"`
	Currency        string `json:"currency"`
}

type mockCheckoutPayment struct {
	mockCheckoutRegistration
	Registration      string `json:"registration"`
	RazorpayPaymentID string `json:"razorpay_payment_id"`
}

type mockAuthorizeRequest struct {
	RazorpayOrderID string `json:"razorpay_order_id"`
	Status          string `json:"status"`
	Method          string `json:"method"`
}

type razorpayVerificationRequest struct {
	OrderID           int    `json:"order_id"`
	RazorpayOrderID   string `json:"razorpay_order_id"`
	RazorpayPaymentID string `json:"razorpay_payment_id"`
	RazorpaySignature string `json:"razorpay_signature"`
}

type mockAuthorizeResponse struct {
	RazorpayOrderID   string `json:"razorpay_order_id"`
	RazorpayPaymentID string `json:"razorpay_payment_id"`
	RazorpaySignature string `json:"razorpay_signature"`
	Status            string `json:"status"`
	OrderStatus       string `json:"order_status"`
	Method            string `json:"method,omitempty"`
}

func NewRazorpayHandlers(
	pool *pgxpool.Pool,
	config RazorpayConfig,
	brokers ...*services.EventBroker,
) (*RazorpayHandlers, error) {
	config.KeyID = strings.TrimSpace(config.KeyID)
	config.KeySecret = strings.TrimSpace(config.KeySecret)
	mode, err := resolveRazorpayMode(config)
	if err != nil {
		return nil, err
	}
	if config.KeyID == "" && config.KeySecret == "" {
		config.KeyID = mockRazorpayKeyID
		config.KeySecret = mockRazorpayKeySecret
	}
	return &RazorpayHandlers{
		pool:           pool,
		paymentService: services.NewRazorpayPaymentService(pool, brokers...),
		webhookService: services.NewPaymentWebhookService(pool, brokers...),
		mode:           mode,
		keyID:          config.KeyID,
		keySecret:      []byte(config.KeySecret),
		client:         &http.Client{Timeout: 10 * time.Second},
		ordersURL:      razorpayOrdersURL,
	}, nil
}

func resolveRazorpayMode(config RazorpayConfig) (string, error) {
	mode := strings.ToLower(strings.TrimSpace(config.Mode))
	if mode == "" {
		mode = "mock"
	}
	if mode != "mock" && mode != "live" {
		return "", fmt.Errorf("PAYMENT_MODE must be mock or live, got %q", mode)
	}
	if hasRealRazorpayKeys(config.KeyID, config.KeySecret) {
		return "live", nil
	}
	if mode == "live" {
		return "", errors.New("PAYMENT_MODE=live requires real RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET")
	}
	return mode, nil
}

func hasRealRazorpayKeys(keyID, keySecret string) bool {
	keyID = strings.TrimSpace(keyID)
	keySecret = strings.TrimSpace(keySecret)
	return (strings.HasPrefix(keyID, "rzp_test_") || strings.HasPrefix(keyID, "rzp_live_")) &&
		!strings.HasPrefix(keyID, "rzp_test_mock_") &&
		keySecret != "" && !strings.HasPrefix(keySecret, "mock_secret_") &&
		keySecret != "replace_with_your_razorpay_key_secret"
}

func (handlers *RazorpayHandlers) Mode() string {
	return handlers.mode
}

func (handlers *RazorpayHandlers) RegisterRoutes(router gin.IRouter) {
	router.POST("/api/payments/mock-order", middleware.AuthRequired(), handlers.RegisterMockCheckout)
	api := router.Group("/api/payments/razorpay", middleware.AuthRequired())
	api.POST("/create-order", handlers.CreateOrder)
	api.POST("/mock-authorize", handlers.MockAuthorize)
	api.POST("/verify", handlers.VerifyPayment)
}

func (handlers *RazorpayHandlers) CreateOrder(c *gin.Context) {
	var request createRazorpayOrderRequest
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 4<<10)
	if err := c.ShouldBindJSON(&request); err != nil || request.OrderID <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "order_id must be a positive integer"})
		return
	}
	handlers.createOrder(c, request)
}

func (handlers *RazorpayHandlers) RegisterMockCheckout(c *gin.Context) {
	if handlers.mode != "mock" {
		handlers.writeError(c, errMockModeOnly)
		return
	}
	var request struct {
		createRazorpayOrderRequest
		mockCheckoutRegistration
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 4<<10)
	if err := c.ShouldBindJSON(&request); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid mock checkout request"})
		return
	}
	if request.OrderID > 0 {
		handlers.createOrder(c, request.createRazorpayOrderRequest)
		return
	}
	if !request.mockCheckoutRegistration.valid() {
		c.JSON(http.StatusBadRequest, gin.H{"error": "a Pitor mock order ID and an INR amount in paise are required"})
		return
	}
	email, ok := authenticatedEmail(c, handlers.pool)
	if !ok {
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"razorpay_order_id": request.RazorpayOrderID,
		"amount":            request.Amount,
		"currency":          request.Currency,
		"mode":              "mock",
		"registration":      handlers.signMockCheckout(request.mockCheckoutRegistration, email),
	})
}

func (request mockCheckoutRegistration) valid() bool {
	return mockCheckoutOrderID.MatchString(request.RazorpayOrderID) && request.Currency == "INR" && request.Amount >= 0
}

func (handlers *RazorpayHandlers) signMockCheckout(order mockCheckoutRegistration, email string) string {
	return signRazorpayPayment(handlers.keySecret, "mock-checkout:"+order.RazorpayOrderID,
		fmt.Sprintf("%d|%s|%s", order.Amount, order.Currency, strings.ToLower(email)))
}

func (handlers *RazorpayHandlers) verifyMockCheckout(payment mockCheckoutPayment, method, email, idempotencyKey string) bool {
	if handlers.mode != "mock" || !payment.mockCheckoutRegistration.valid() ||
		payment.RazorpayOrderID != idempotencyKey || !mockCheckoutPaymentID.MatchString(payment.RazorpayPaymentID) {
		return false
	}
	switch method {
	case "upi", "card", "netbanking":
		return hmac.Equal([]byte(handlers.signMockCheckout(payment.mockCheckoutRegistration, email)), []byte(payment.Registration))
	default:
		return false
	}
}

func (handlers *RazorpayHandlers) createOrder(c *gin.Context, request createRazorpayOrderRequest) {
	idempotencyKey := strings.TrimSpace(c.GetHeader("Idempotency-Key"))
	if idempotencyKey == "" || len(idempotencyKey) > 100 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "use the Idempotency-Key from order creation"})
		return
	}
	if handlers.keyID == "" || len(handlers.keySecret) == 0 {
		handlers.writeError(c, errRazorpayNotConfigured)
		return
	}

	email, ok := authenticatedEmail(c, handlers.pool)
	if !ok {
		return
	}
	ctx := c.Request.Context()
	tx, err := handlers.pool.Begin(ctx)
	if err != nil {
		handlers.writeError(c, err)
		return
	}
	defer tx.Rollback(context.Background())

	var amount int64
	var orderStatus, existingRazorpayOrderID string
	err = tx.QueryRow(ctx,
		`SELECT (total_amount * 100)::bigint, status, COALESCE(razorpay_order_id, '')
		 FROM orders WHERE id = $1 AND idempotency_key = $2 AND customer_email = $3 FOR UPDATE`, request.OrderID, idempotencyKey, email,
	).Scan(&amount, &orderStatus, &existingRazorpayOrderID)
	if errors.Is(err, pgx.ErrNoRows) {
		handlers.writeError(c, services.ErrRazorpayOrderNotFound)
		return
	}
	if err != nil {
		handlers.writeError(c, fmt.Errorf("load order %d for Razorpay checkout: %w", request.OrderID, err))
		return
	}
	if orderStatus != "PENDING" {
		handlers.writeError(c, services.ErrRazorpayPaymentState)
		return
	}
	if amount <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "order total must be greater than zero"})
		return
	}
	if existingRazorpayOrderID != "" {
		isMock := services.IsMockRazorpayOrderID(existingRazorpayOrderID)
		if isMock == (handlers.mode == "mock") {
			c.JSON(http.StatusOK, razorpayOrderResponse(existingRazorpayOrderID, amount, handlers.keyID, handlers.mode))
			return
		}
		if !isMock {
			handlers.writeError(c, services.ErrRazorpayPaymentState)
			return
		}
	}

	var providerOrderID string
	if handlers.mode == "mock" {
		providerOrderID, err = randomRazorpayID(fmt.Sprintf("%s%d_", services.MockRazorpayOrderPrefix, time.Now().UnixMilli()))
	} else {
		providerOrderID, err = handlers.createLiveOrder(ctx, request.OrderID, amount)
	}
	if err != nil {
		c.Error(fmt.Errorf("create Razorpay order for Pitor order %d: %w", request.OrderID, err))
		if errors.Is(err, errRazorpayProvider) {
			c.JSON(http.StatusBadGateway, gin.H{"error": "Razorpay could not create the payment order"})
		} else {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "could not create payment order"})
		}
		return
	}

	if _, err := tx.Exec(ctx,
		`UPDATE orders SET razorpay_order_id = $1, mock_authorized_payment_id = NULL WHERE id = $2`,
		providerOrderID, request.OrderID,
	); err != nil {
		handlers.writeError(c, fmt.Errorf("save Razorpay order for Pitor order %d: %w", request.OrderID, err))
		return
	}
	if err := tx.Commit(ctx); err != nil {
		handlers.writeError(c, fmt.Errorf("commit Razorpay order for Pitor order %d: %w", request.OrderID, err))
		return
	}
	c.JSON(http.StatusOK, razorpayOrderResponse(providerOrderID, amount, handlers.keyID, handlers.mode))
}

func (handlers *RazorpayHandlers) createLiveOrder(
	ctx context.Context,
	orderID int,
	amount int64,
) (string, error) {
	body, err := json.Marshal(struct {
		Amount   int64             `json:"amount"`
		Currency string            `json:"currency"`
		Receipt  string            `json:"receipt"`
		Notes    map[string]string `json:"notes"`
	}{
		Amount:   amount,
		Currency: "INR",
		Receipt:  fmt.Sprintf("pitor-%d", orderID),
		Notes:    map[string]string{"pitor_order_id": fmt.Sprint(orderID)},
	})
	if err != nil {
		return "", fmt.Errorf("encode Razorpay order request: %w", err)
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, handlers.ordersURL, bytes.NewReader(body))
	if err != nil {
		return "", fmt.Errorf("create Razorpay order request: %w", err)
	}
	request.SetBasicAuth(handlers.keyID, string(handlers.keySecret))
	request.Header.Set("Content-Type", "application/json")
	var result struct {
		ID string `json:"id"`
	}
	if err := handlers.readProviderResponse(request, &result); err != nil {
		return "", err
	}
	if !strings.HasPrefix(result.ID, "order_") || services.IsMockRazorpayOrderID(result.ID) || len(result.ID) > 100 {
		return "", fmt.Errorf("%w: invalid order response", errRazorpayProvider)
	}
	return result.ID, nil
}

func (handlers *RazorpayHandlers) confirmLivePayment(ctx context.Context, orderID, paymentID string, amount int64) error {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, razorpayPaymentsURL+url.PathEscape(paymentID), nil)
	if err != nil {
		return fmt.Errorf("create Razorpay payment lookup: %w", err)
	}
	request.SetBasicAuth(handlers.keyID, string(handlers.keySecret))
	var result struct {
		ID       string `json:"id"`
		OrderID  string `json:"order_id"`
		Amount   int64  `json:"amount"`
		Currency string `json:"currency"`
		Status   string `json:"status"`
	}
	if err := handlers.readProviderResponse(request, &result); err != nil {
		return err
	}
	if result.ID != paymentID || result.OrderID != orderID || result.Amount != amount || result.Currency != "INR" {
		return services.ErrRazorpayOrderMismatch
	}
	if result.Status != "captured" {
		return errRazorpayNotCaptured
	}
	return nil
}

func (handlers *RazorpayHandlers) readProviderResponse(request *http.Request, result any) error {
	response, err := handlers.client.Do(request)
	if err != nil {
		return fmt.Errorf("%w: %v", errRazorpayProvider, err)
	}
	defer response.Body.Close()
	responseBody, err := io.ReadAll(io.LimitReader(response.Body, 64<<10))
	if err != nil {
		return fmt.Errorf("%w: could not read provider response: %v", errRazorpayProvider, err)
	}
	if response.StatusCode < http.StatusOK || response.StatusCode >= http.StatusMultipleChoices {
		return fmt.Errorf("%w: provider returned HTTP %d", errRazorpayProvider, response.StatusCode)
	}
	if err := json.Unmarshal(responseBody, result); err != nil {
		return fmt.Errorf("%w: invalid provider response", errRazorpayProvider)
	}
	return nil
}

func (handlers *RazorpayHandlers) MockAuthorize(c *gin.Context) {
	if handlers.mode != "mock" {
		handlers.writeError(c, errMockModeOnly)
		return
	}
	if len(handlers.keySecret) == 0 {
		handlers.writeError(c, errRazorpayNotConfigured)
		return
	}
	var request mockAuthorizeRequest
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 4<<10)
	if err := c.ShouldBindJSON(&request); err != nil ||
		!services.IsMockRazorpayOrderID(request.RazorpayOrderID) ||
		len(request.RazorpayOrderID) > 100 ||
		(request.Status != "success" && request.Status != "failed") ||
		(request.Method != "" && request.Method != "upi" && request.Method != "card" && request.Method != "netbanking") {
		c.JSON(http.StatusBadRequest, gin.H{"error": "razorpay_order_id and status success or failed are required"})
		return
	}

	paymentID, err := randomRazorpayID("pay_Pitor")
	if err != nil {
		handlers.writeError(c, err)
		return
	}

	email, ok := authenticatedEmail(c, handlers.pool)
	if !ok {
		return
	}
	ctx := c.Request.Context()
	var orderStatus, method string
	if request.Status == "failed" {
		var orderID int
		err := handlers.pool.QueryRow(ctx, `SELECT id FROM orders WHERE razorpay_order_id = $1 AND customer_email = $2`,
			request.RazorpayOrderID, email).Scan(&orderID)
		if errors.Is(err, pgx.ErrNoRows) {
			handlers.writeError(c, services.ErrRazorpayOrderNotFound)
			return
		}
		if err != nil {
			handlers.writeError(c, err)
			return
		}
		result, err := handlers.webhookService.ProcessMockRazorpayFailure(ctx, request.RazorpayOrderID, paymentID)
		if err != nil {
			handlers.writeError(c, err)
			return
		}
		orderStatus = result.OrderStatus
	} else {
		err := handlers.pool.QueryRow(ctx,
			`UPDATE orders
			 SET payment_method = CASE WHEN mock_authorized_payment_id IS NULL AND $4 <> '' THEN $4 ELSE payment_method END,
			     mock_authorized_payment_id = COALESCE(mock_authorized_payment_id, $2)
			 WHERE razorpay_order_id = $1 AND customer_email = $3 AND (status = 'PENDING' OR
			       (status = 'PAID' AND razorpay_payment_id = mock_authorized_payment_id))
			 RETURNING status, mock_authorized_payment_id, payment_method`, request.RazorpayOrderID, paymentID, email, request.Method,
		).Scan(&orderStatus, &paymentID, &method)
		if errors.Is(err, pgx.ErrNoRows) {
			err = services.ErrRazorpayPaymentState
		}
		if err != nil {
			handlers.writeError(c, err)
			return
		}
	}

	c.JSON(http.StatusOK, mockAuthorizeResponse{
		RazorpayOrderID:   request.RazorpayOrderID,
		RazorpayPaymentID: paymentID,
		RazorpaySignature: signRazorpayPayment(handlers.keySecret, request.RazorpayOrderID, paymentID),
		Status:            request.Status,
		OrderStatus:       orderStatus,
		Method:            method,
	})
}

func (handlers *RazorpayHandlers) VerifyPayment(c *gin.Context) {
	if len(handlers.keySecret) == 0 {
		handlers.writeError(c, errRazorpayNotConfigured)
		return
	}
	var request razorpayVerificationRequest
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 4<<10)
	if err := c.ShouldBindJSON(&request); err != nil ||
		request.OrderID <= 0 ||
		strings.TrimSpace(request.RazorpayOrderID) == "" ||
		len(request.RazorpayOrderID) > 100 ||
		strings.TrimSpace(request.RazorpayPaymentID) == "" ||
		len(request.RazorpayPaymentID) > 100 ||
		strings.TrimSpace(request.RazorpaySignature) == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "order_id, Razorpay order, payment, and signature are required"})
		return
	}
	email, ok := authenticatedEmail(c, handlers.pool)
	if !ok {
		return
	}
	ctx := c.Request.Context()
	var storedOrderID, storedPaymentID, orderStatus string
	var amount int64
	err := handlers.pool.QueryRow(ctx,
		`SELECT COALESCE(razorpay_order_id, ''), COALESCE(razorpay_payment_id, ''),
		        status, (total_amount * 100)::bigint
		 FROM orders WHERE id = $1 AND customer_email = $2`, request.OrderID, email,
	).Scan(&storedOrderID, &storedPaymentID, &orderStatus, &amount)
	if errors.Is(err, pgx.ErrNoRows) {
		handlers.writeError(c, services.ErrRazorpayOrderNotFound)
		return
	}
	if err != nil {
		handlers.writeError(c, err)
		return
	}
	if storedOrderID != request.RazorpayOrderID ||
		services.IsMockRazorpayOrderID(storedOrderID) != (handlers.mode == "mock") {
		handlers.writeError(c, services.ErrRazorpayOrderMismatch)
		return
	}
	if !verifyRazorpayPaymentSignature(
		handlers.keySecret,
		storedOrderID,
		request.RazorpayPaymentID,
		request.RazorpaySignature,
	) {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid Razorpay payment signature"})
		return
	}
	if orderStatus != "PENDING" && (orderStatus != "PAID" || storedPaymentID != request.RazorpayPaymentID) {
		handlers.writeError(c, services.ErrRazorpayPaymentState)
		return
	}
	if handlers.mode == "live" && orderStatus == "PENDING" {
		if err := handlers.confirmLivePayment(ctx, storedOrderID, request.RazorpayPaymentID, amount); err != nil {
			handlers.writeError(c, err)
			return
		}
	}

	result, err := handlers.paymentService.VerifyPayment(
		ctx,
		request.OrderID,
		request.RazorpayOrderID,
		request.RazorpayPaymentID,
	)
	if err != nil {
		handlers.writeError(c, err)
		return
	}
	c.JSON(http.StatusOK, result)
}

func (handlers *RazorpayHandlers) writeError(c *gin.Context, err error) {
	switch {
	case errors.Is(err, services.ErrRazorpayOrderNotFound), errors.Is(err, services.ErrPaymentOrderNotFound):
		c.JSON(http.StatusNotFound, gin.H{"error": "order not found"})
	case errors.Is(err, services.ErrRazorpayOrderMismatch):
		c.JSON(http.StatusConflict, gin.H{"error": "Razorpay order does not match this order"})
	case errors.Is(err, services.ErrRazorpayPaymentState), errors.Is(err, services.ErrPaymentTransition):
		c.JSON(http.StatusConflict, gin.H{"error": "order is not awaiting payment"})
	case errors.Is(err, services.ErrRazorpayPaymentUsed):
		c.JSON(http.StatusConflict, gin.H{"error": "Razorpay payment is already assigned"})
	case errors.Is(err, errMockModeOnly):
		c.JSON(http.StatusNotFound, gin.H{"error": "mock payment authorization is disabled"})
	case errors.Is(err, errRazorpayNotCaptured):
		c.JSON(http.StatusConflict, gin.H{
			"code":  "PAYMENT_CAPTURE_PENDING",
			"error": "Razorpay is still confirming your payment. Retry verification.",
		})
	case errors.Is(err, errRazorpayProvider):
		c.Error(err)
		c.JSON(http.StatusBadGateway, gin.H{"error": "could not confirm payment with Razorpay"})
	case errors.Is(err, errRazorpayNotConfigured):
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Razorpay is not configured"})
	default:
		c.Error(fmt.Errorf("process Razorpay payment: %w", err))
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not process Razorpay payment"})
	}
}

func razorpayOrderResponse(orderID string, amount int64, keyID, mode string) RazorpayOrderResponse {
	return RazorpayOrderResponse{
		RazorpayOrderID: orderID,
		Amount:          amount,
		Currency:        "INR",
		KeyID:           keyID,
		Mode:            mode,
	}
}

func randomRazorpayID(prefix string) (string, error) {
	var value [16]byte
	if _, err := rand.Read(value[:]); err != nil {
		return "", fmt.Errorf("generate random Razorpay ID: %w", err)
	}
	return prefix + hex.EncodeToString(value[:]), nil
}

func signRazorpayPayment(secret []byte, razorpayOrderID, razorpayPaymentID string) string {
	mac := hmac.New(sha256.New, secret)
	_, _ = mac.Write([]byte(razorpayOrderID + "|" + razorpayPaymentID))
	return hex.EncodeToString(mac.Sum(nil))
}

func verifyRazorpayPaymentSignature(
	secret []byte,
	razorpayOrderID string,
	razorpayPaymentID string,
	signature string,
) bool {
	provided, err := hex.DecodeString(strings.TrimSpace(signature))
	if err != nil || len(provided) != sha256.Size || len(secret) == 0 {
		return false
	}
	expected := hmac.New(sha256.New, secret)
	_, _ = expected.Write([]byte(razorpayOrderID + "|" + razorpayPaymentID))
	return hmac.Equal(expected.Sum(nil), provided)
}
