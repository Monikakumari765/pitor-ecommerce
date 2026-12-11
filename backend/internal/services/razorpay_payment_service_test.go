package services

import (
	"context"
	"errors"
	"testing"
)

func TestRazorpayPaymentVerificationMarksOrderPaid(t *testing.T) {
	pool := integrationTestPool(t)
	productID, keyPrefix := createIntegrationFixture(t, pool, 3)
	orderService := NewOrderService(pool)
	order, created, err := orderService.CreateOrder(
		context.Background(),
		integrationOrderInput(keyPrefix+"-razorpay", productID),
	)
	if err != nil {
		t.Fatalf("create pending order: %v", err)
	}
	if !created {
		t.Fatal("CreateOrder() created = false, want true")
	}

	const razorpayOrderID = "order_mock_integration"
	const razorpayPaymentID = "pay_mock_integration"
	if _, err := pool.Exec(context.Background(),
		`UPDATE orders SET razorpay_order_id = $1, mock_authorized_payment_id = $2 WHERE id = $3`,
		razorpayOrderID, razorpayPaymentID, order.ID,
	); err != nil {
		t.Fatalf("associate Razorpay order: %v", err)
	}

	service := NewRazorpayPaymentService(pool)
	if _, err := service.VerifyPayment(context.Background(), order.ID, "order_mock_wrong", razorpayPaymentID); !errors.Is(err, ErrRazorpayOrderMismatch) {
		t.Fatalf("VerifyPayment() mismatch error = %v, want ErrRazorpayOrderMismatch", err)
	}

	if _, err := service.VerifyPayment(context.Background(), order.ID, razorpayOrderID, "pay_mock_unauthorized"); !errors.Is(err, ErrRazorpayOrderMismatch) {
		t.Fatalf("VerifyPayment() unauthorized mock payment error = %v, want ErrRazorpayOrderMismatch", err)
	}

	result, err := service.VerifyPayment(context.Background(), order.ID, razorpayOrderID, razorpayPaymentID)
	if err != nil {
		t.Fatalf("verify Razorpay payment: %v", err)
	}
	if result.OrderStatus != "PAID" || result.RazorpayPaymentID != razorpayPaymentID {
		t.Fatalf("verification result = %+v, want PAID with payment ID", result)
	}

	duplicate, err := service.VerifyPayment(context.Background(), order.ID, razorpayOrderID, razorpayPaymentID)
	if err != nil {
		t.Fatalf("repeat Razorpay verification: %v", err)
	}
	if !duplicate.AlreadyProcessed {
		t.Fatal("repeat verification AlreadyProcessed = false, want true")
	}

	var status, storedPaymentID string
	if err := pool.QueryRow(context.Background(),
		`SELECT status, razorpay_payment_id FROM orders WHERE id = $1`, order.ID,
	).Scan(&status, &storedPaymentID); err != nil {
		t.Fatalf("read paid order: %v", err)
	}
	if status != "PAID" || storedPaymentID != razorpayPaymentID {
		t.Fatalf("stored order = (%q, %q), want (PAID, %q)", status, storedPaymentID, razorpayPaymentID)
	}

	var auditCount int
	if err := pool.QueryRow(context.Background(),
		`SELECT COUNT(*) FROM inventory_audit_logs
		 WHERE product_id = $1 AND reason = 'RAZORPAY_PAYMENT_VERIFIED'`,
		productID,
	).Scan(&auditCount); err != nil {
		t.Fatalf("count Razorpay verification audit rows: %v", err)
	}
	if auditCount != 1 {
		t.Fatalf("Razorpay verification audit rows = %d, want 1", auditCount)
	}
}
