package handlers

import (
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
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
	"pitor/backend/internal/middleware"
	"pitor/backend/internal/services"
)

const maxWebhookBodySize = 1 << 20

var (
	errInvalidWebhookSignature = errors.New("invalid webhook signature")
	errWebhookNotConfigured    = errors.New("payment webhook is not configured")
)

type WebhookHandlers struct {
	service *services.PaymentWebhookService
	secret  []byte
}

func NewWebhookHandlers(pool *pgxpool.Pool, secret string, brokers ...*services.EventBroker) *WebhookHandlers {
	return &WebhookHandlers{
		service: services.NewPaymentWebhookService(pool, brokers...),
		secret:  []byte(secret),
	}
}

func (handlers *WebhookHandlers) RegisterRoutes(router gin.IRouter) {
	router.POST("/api/webhooks/payment", handlers.HandlePaymentWebhook)
}

func (handlers *WebhookHandlers) RegisterSimulationRoute(router gin.IRouter) {
	router.POST("/api/orders/:id/simulate-payment", middleware.AuthRequired(), middleware.AdminOnly(), handlers.SimulatePayment)
}

func (handlers *WebhookHandlers) HandlePaymentWebhook(c *gin.Context) {
	body, err := io.ReadAll(http.MaxBytesReader(c.Writer, c.Request.Body, maxWebhookBodySize))
	if err != nil {
		c.JSON(http.StatusRequestEntityTooLarge, gin.H{"error": "webhook request body is too large or unreadable"})
		return
	}
	result, err := handlers.processSignedEvent(c.Request.Context(), body, c.GetHeader("X-Pitor-Signature"))
	if err != nil {
		handlers.writeWebhookError(c, err)
		return
	}
	c.JSON(http.StatusOK, result)
}

func (handlers *WebhookHandlers) SimulatePayment(c *gin.Context) {
	orderID, err := strconv.Atoi(c.Param("id"))
	if err != nil || orderID <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id must be a positive integer"})
		return
	}
	var request struct {
		EventType string `json:"event_type"`
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 4<<10)
	if err := c.ShouldBindJSON(&request); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "event_type must be payment.succeeded or payment.failed"})
		return
	}

	var eventID [16]byte
	if _, err := rand.Read(eventID[:]); err != nil {
		c.Error(fmt.Errorf("generate simulated payment event ID: %w", err))
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not simulate payment"})
		return
	}
	event := services.PaymentWebhookEvent{
		EventID:   hex.EncodeToString(eventID[:]),
		OrderID:   orderID,
		EventType: request.EventType,
	}
	body, err := json.Marshal(event)
	if err != nil {
		c.Error(fmt.Errorf("encode simulated payment event: %w", err))
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not simulate payment"})
		return
	}

	signature := signWebhookBody(handlers.secret, body)
	result, err := handlers.processSignedEvent(c.Request.Context(), body, signature)
	if err != nil {
		handlers.writeWebhookError(c, err)
		return
	}
	c.JSON(http.StatusOK, result)
}

func (handlers *WebhookHandlers) processSignedEvent(
	ctx context.Context,
	body []byte,
	signature string,
) (services.PaymentWebhookResult, error) {
	if len(handlers.secret) == 0 {
		return services.PaymentWebhookResult{}, errWebhookNotConfigured
	}
	if !verifyWebhookSignature(handlers.secret, body, signature) {
		return services.PaymentWebhookResult{}, errInvalidWebhookSignature
	}

	var event services.PaymentWebhookEvent
	if err := json.Unmarshal(body, &event); err != nil {
		return services.PaymentWebhookResult{}, fmt.Errorf("%w: malformed JSON", services.ErrInvalidPaymentEvent)
	}
	return handlers.service.ProcessPaymentEvent(ctx, event)
}

func (handlers *WebhookHandlers) writeWebhookError(c *gin.Context, err error) {
	switch {
	case errors.Is(err, errInvalidWebhookSignature):
		c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid webhook signature"})
	case errors.Is(err, errWebhookNotConfigured):
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "payment webhook is not configured"})
	case errors.Is(err, services.ErrInvalidPaymentEvent):
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid payment event"})
	case errors.Is(err, services.ErrPaymentOrderNotFound):
		c.JSON(http.StatusNotFound, gin.H{"error": "order not found"})
	case errors.Is(err, services.ErrPaymentTransition):
		c.JSON(http.StatusConflict, gin.H{"error": "payment event conflicts with order status"})
	default:
		c.Error(fmt.Errorf("process payment webhook: %w", err))
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not process payment event"})
	}
}

func signWebhookBody(secret, body []byte) string {
	mac := hmac.New(sha256.New, secret)
	_, _ = mac.Write(body)
	return hex.EncodeToString(mac.Sum(nil))
}

func verifyWebhookSignature(secret, body []byte, signature string) bool {
	signatureBytes, err := hex.DecodeString(strings.TrimSpace(signature))
	if err != nil || len(signatureBytes) != sha256.Size {
		return false
	}
	expectedMAC := hmac.New(sha256.New, secret)
	_, _ = expectedMAC.Write(body)
	return hmac.Equal(expectedMAC.Sum(nil), signatureBytes)
}
