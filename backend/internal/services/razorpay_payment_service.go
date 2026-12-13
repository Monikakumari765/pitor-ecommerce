package services

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

const MockRazorpayOrderPrefix = "order_Pitor"

func IsMockRazorpayOrderID(id string) bool {
	return strings.HasPrefix(id, MockRazorpayOrderPrefix) || strings.HasPrefix(id, "order_mock_")
}

var (
	ErrRazorpayOrderNotFound = errors.New("Razorpay order not found")
	ErrRazorpayOrderMismatch = errors.New("Razorpay order does not match the Pitor order")
	ErrRazorpayPaymentState  = errors.New("Razorpay payment conflicts with order status")
	ErrRazorpayPaymentUsed   = errors.New("Razorpay payment ID is already assigned")
)

type RazorpayPaymentResult struct {
	OrderID           int    `json:"order_id"`
	OrderStatus       string `json:"order_status"`
	RazorpayPaymentID string `json:"razorpay_payment_id"`
	AlreadyProcessed  bool   `json:"already_processed,omitempty"`
}

type RazorpayPaymentService struct {
	pool   *pgxpool.Pool
	broker *EventBroker
}

func NewRazorpayPaymentService(pool *pgxpool.Pool, brokers ...*EventBroker) *RazorpayPaymentService {
	service := &RazorpayPaymentService{pool: pool}
	if len(brokers) > 0 {
		service.broker = brokers[0]
	}
	return service
}

func (service *RazorpayPaymentService) VerifyPayment(
	ctx context.Context,
	orderID int,
	razorpayOrderID string,
	razorpayPaymentID string,
) (RazorpayPaymentResult, error) {
	razorpayOrderID = strings.TrimSpace(razorpayOrderID)
	razorpayPaymentID = strings.TrimSpace(razorpayPaymentID)
	if orderID <= 0 || razorpayOrderID == "" || len(razorpayOrderID) > 100 ||
		razorpayPaymentID == "" || len(razorpayPaymentID) > 100 {
		return RazorpayPaymentResult{}, ErrInvalidOrder
	}

	tx, err := service.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return RazorpayPaymentResult{}, fmt.Errorf("begin Razorpay verification transaction: %w", err)
	}
	defer tx.Rollback(context.Background())

	var status, storedOrderID, storedPaymentID, authorizedPaymentID string
	if err := tx.QueryRow(ctx,
		`SELECT status, COALESCE(razorpay_order_id, ''), COALESCE(razorpay_payment_id, ''),
		        COALESCE(mock_authorized_payment_id, '')
		 FROM orders WHERE id = $1 FOR UPDATE`, orderID,
	).Scan(&status, &storedOrderID, &storedPaymentID, &authorizedPaymentID); errors.Is(err, pgx.ErrNoRows) {
		return RazorpayPaymentResult{}, ErrRazorpayOrderNotFound
	} else if err != nil {
		return RazorpayPaymentResult{}, fmt.Errorf("lock Pitor order %d for Razorpay verification: %w", orderID, err)
	}

	if storedOrderID != razorpayOrderID {
		return RazorpayPaymentResult{}, ErrRazorpayOrderMismatch
	}
	if IsMockRazorpayOrderID(storedOrderID) &&
		razorpayPaymentID != authorizedPaymentID && razorpayPaymentID != storedPaymentID {
		return RazorpayPaymentResult{}, ErrRazorpayOrderMismatch
	}
	if status == "PAID" && storedPaymentID == razorpayPaymentID {
		if err := tx.Commit(ctx); err != nil {
			return RazorpayPaymentResult{}, fmt.Errorf("commit duplicate Razorpay verification: %w", err)
		}
		return RazorpayPaymentResult{
			OrderID:           orderID,
			OrderStatus:       status,
			RazorpayPaymentID: storedPaymentID,
			AlreadyProcessed:  true,
		}, nil
	}
	if status != "PENDING" {
		return RazorpayPaymentResult{}, fmt.Errorf("%w: order %d is %s", ErrRazorpayPaymentState, orderID, status)
	}

	items, err := loadPaymentOrderItems(ctx, tx, orderID)
	if err != nil {
		return RazorpayPaymentResult{}, err
	}
	commandTag, err := tx.Exec(ctx,
		`UPDATE orders
		 SET status = 'PAID', razorpay_payment_id = $1
		 WHERE id = $2 AND status = 'PENDING' AND razorpay_order_id = $3`,
		razorpayPaymentID, orderID, razorpayOrderID,
	)
	if err != nil {
		var pgError *pgconn.PgError
		if errors.As(err, &pgError) && pgError.Code == "23505" {
			return RazorpayPaymentResult{}, ErrRazorpayPaymentUsed
		}
		return RazorpayPaymentResult{}, fmt.Errorf("mark Pitor order %d paid: %w", orderID, err)
	}
	if commandTag.RowsAffected() != 1 {
		return RazorpayPaymentResult{}, ErrRazorpayPaymentState
	}

	for _, item := range items {
		if _, err := tx.Exec(ctx,
			`INSERT INTO inventory_audit_logs (product_id, change_amount, reason)
			 VALUES ($1, $2, 'RAZORPAY_PAYMENT_VERIFIED')`,
			item.productID, -item.quantity,
		); err != nil {
			return RazorpayPaymentResult{}, fmt.Errorf("audit Razorpay payment for order %d product %d: %w",
				orderID, item.productID, err)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return RazorpayPaymentResult{}, fmt.Errorf("commit Razorpay verification for order %d: %w", orderID, err)
	}

	if service.broker != nil {
		service.broker.PublishEvent(Event{
			Type:    "ORDER_UPDATED",
			OrderID: orderID,
			Status:  "PAID",
		})
	}
	return RazorpayPaymentResult{
		OrderID:           orderID,
		OrderStatus:       "PAID",
		RazorpayPaymentID: razorpayPaymentID,
	}, nil
}
