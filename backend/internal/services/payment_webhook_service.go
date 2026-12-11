package services

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	PaymentSucceeded = "payment.succeeded"
	PaymentFailed    = "payment.failed"
)

var (
	ErrInvalidPaymentEvent  = errors.New("invalid payment event")
	ErrPaymentOrderNotFound = errors.New("payment order not found")
	ErrPaymentTransition    = errors.New("payment event conflicts with order status")
)

type PaymentWebhookEvent struct {
	EventID   string `json:"event_id"`
	OrderID   int    `json:"order_id"`
	EventType string `json:"event_type"`
}

type PaymentWebhookResult struct {
	EventID          string `json:"event_id"`
	OrderID          int    `json:"order_id"`
	EventType        string `json:"event_type"`
	OrderStatus      string `json:"order_status,omitempty"`
	AlreadyProcessed bool   `json:"already_processed,omitempty"`
}

type PaymentWebhookService struct {
	pool   *pgxpool.Pool
	broker *EventBroker
}

func NewPaymentWebhookService(pool *pgxpool.Pool, brokers ...*EventBroker) *PaymentWebhookService {
	service := &PaymentWebhookService{pool: pool}
	if len(brokers) > 0 {
		service.broker = brokers[0]
	}
	return service
}

func (service *PaymentWebhookService) ProcessPaymentEvent(
	ctx context.Context,
	event PaymentWebhookEvent,
) (PaymentWebhookResult, error) {
	return service.processPaymentEvent(ctx, event, "")
}

func (service *PaymentWebhookService) ProcessMockRazorpayFailure(
	ctx context.Context,
	razorpayOrderID, paymentID string,
) (PaymentWebhookResult, error) {
	var orderID int
	err := service.pool.QueryRow(ctx,
		`SELECT id FROM orders WHERE razorpay_order_id = $1`, razorpayOrderID,
	).Scan(&orderID)
	if errors.Is(err, pgx.ErrNoRows) {
		return PaymentWebhookResult{}, ErrPaymentOrderNotFound
	}
	if err != nil {
		return PaymentWebhookResult{}, fmt.Errorf("load mock Razorpay order: %w", err)
	}
	return service.processPaymentEvent(ctx, PaymentWebhookEvent{
		EventID: paymentID, OrderID: orderID, EventType: PaymentFailed,
	}, razorpayOrderID)
}

func (service *PaymentWebhookService) processPaymentEvent(
	ctx context.Context,
	event PaymentWebhookEvent,
	razorpayOrderID string,
) (PaymentWebhookResult, error) {
	event.EventID = strings.TrimSpace(event.EventID)
	if event.EventID == "" || len(event.EventID) > 100 || event.OrderID <= 0 ||
		event.EventType != PaymentSucceeded && event.EventType != PaymentFailed {
		return PaymentWebhookResult{}, ErrInvalidPaymentEvent
	}

	tx, err := service.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return PaymentWebhookResult{}, fmt.Errorf("begin payment webhook transaction: %w", err)
	}
	defer tx.Rollback(context.Background())

	commandTag, err := tx.Exec(ctx,
		`INSERT INTO processed_webhooks (event_id) VALUES ($1)
		 ON CONFLICT (event_id) DO NOTHING`, event.EventID,
	)
	if err != nil {
		return PaymentWebhookResult{}, fmt.Errorf("record payment webhook event: %w", err)
	}
	if commandTag.RowsAffected() == 0 {
		if err := tx.Commit(ctx); err != nil {
			return PaymentWebhookResult{}, fmt.Errorf("commit duplicate payment webhook: %w", err)
		}
		return PaymentWebhookResult{
			EventID:          event.EventID,
			OrderID:          event.OrderID,
			EventType:        event.EventType,
			AlreadyProcessed: true,
		}, nil
	}

	var orderStatus, storedRazorpayOrderID string
	if err := tx.QueryRow(ctx,
		`SELECT status, COALESCE(razorpay_order_id, '') FROM orders WHERE id = $1 FOR UPDATE`, event.OrderID,
	).Scan(&orderStatus, &storedRazorpayOrderID); errors.Is(err, pgx.ErrNoRows) {
		return PaymentWebhookResult{}, ErrPaymentOrderNotFound
	} else if err != nil {
		return PaymentWebhookResult{}, fmt.Errorf("lock payment order %d: %w", event.OrderID, err)
	}

	if storedRazorpayOrderID != razorpayOrderID {
		return PaymentWebhookResult{}, ErrPaymentTransition
	}

	targetStatus := "PAID"
	if event.EventType == PaymentFailed {
		targetStatus = "CANCELLED"
	}
	if orderStatus == targetStatus {
		if err := tx.Commit(ctx); err != nil {
			return PaymentWebhookResult{}, fmt.Errorf("commit already-transitioned payment order: %w", err)
		}
		return paymentResult(event, targetStatus), nil
	}
	if orderStatus != "PENDING" {
		return PaymentWebhookResult{}, fmt.Errorf("%w: order %d is %s", ErrPaymentTransition, event.OrderID, orderStatus)
	}

	items, err := loadPaymentOrderItems(ctx, tx, event.OrderID)
	if err != nil {
		return PaymentWebhookResult{}, err
	}
	if event.EventType == PaymentFailed {
		for _, item := range items {
			commandTag, err := tx.Exec(ctx,
				`UPDATE inventory
				 SET available_stock = available_stock + $1, updated_at = NOW()
				 WHERE product_id = $2`, item.quantity, item.productID,
			)
			if err != nil {
				return PaymentWebhookResult{}, fmt.Errorf("restore inventory for failed order %d product %d: %w",
					event.OrderID, item.productID, err)
			}
			if commandTag.RowsAffected() != 1 {
				return PaymentWebhookResult{}, fmt.Errorf("restore inventory for failed order %d: product %d inventory not found",
					event.OrderID, item.productID)
			}
			if _, err := tx.Exec(ctx,
				`INSERT INTO inventory_audit_logs (product_id, change_amount, reason)
				 VALUES ($1, $2, 'PAYMENT_FAILED_ROLLBACK')`, item.productID, item.quantity,
			); err != nil {
				return PaymentWebhookResult{}, fmt.Errorf("audit failed payment for order %d product %d: %w",
					event.OrderID, item.productID, err)
			}
		}
	} else {
		for _, item := range items {
			if _, err := tx.Exec(ctx,
				`INSERT INTO inventory_audit_logs (product_id, change_amount, reason)
				 VALUES ($1, $2, 'PAYMENT_CONFIRMED')`, item.productID, -item.quantity,
			); err != nil {
				return PaymentWebhookResult{}, fmt.Errorf("audit successful payment for order %d product %d: %w",
					event.OrderID, item.productID, err)
			}
		}
	}

	commandTag, err = tx.Exec(ctx,
		`UPDATE orders SET status = $1 WHERE id = $2 AND status = 'PENDING'`,
		targetStatus, event.OrderID,
	)
	if err != nil {
		return PaymentWebhookResult{}, fmt.Errorf("update payment order %d status: %w", event.OrderID, err)
	}
	if commandTag.RowsAffected() != 1 {
		return PaymentWebhookResult{}, fmt.Errorf("%w: order %d changed during payment processing", ErrPaymentTransition, event.OrderID)
	}
	if err := tx.Commit(ctx); err != nil {
		return PaymentWebhookResult{}, fmt.Errorf("commit payment webhook transaction: %w", err)
	}

	if service.broker != nil {
		service.broker.PublishEvent(Event{
			Type:    "ORDER_UPDATED",
			OrderID: event.OrderID,
			Status:  targetStatus,
		})
	}
	return paymentResult(event, targetStatus), nil
}

type paymentOrderItem struct {
	productID int
	quantity  int
}

func loadPaymentOrderItems(
	ctx context.Context,
	tx pgx.Tx,
	orderID int,
) ([]paymentOrderItem, error) {
	rows, err := tx.Query(ctx,
		`SELECT product_id, quantity FROM order_items WHERE order_id = $1 ORDER BY product_id`,
		orderID,
	)
	if err != nil {
		return nil, fmt.Errorf("load items for payment order %d: %w", orderID, err)
	}
	defer rows.Close()

	items := make([]paymentOrderItem, 0)
	for rows.Next() {
		var item paymentOrderItem
		if err := rows.Scan(&item.productID, &item.quantity); err != nil {
			return nil, fmt.Errorf("scan items for payment order %d: %w", orderID, err)
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate items for payment order %d: %w", orderID, err)
	}
	return items, nil
}

func paymentResult(event PaymentWebhookEvent, status string) PaymentWebhookResult {
	return PaymentWebhookResult{
		EventID:     event.EventID,
		OrderID:     event.OrderID,
		EventType:   event.EventType,
		OrderStatus: status,
	}
}
