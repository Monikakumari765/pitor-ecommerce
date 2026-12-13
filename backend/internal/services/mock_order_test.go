package services

import (
	"context"
	"errors"
	"testing"
)

func TestCreateMockOrderChecksTotalAndReplaysIdempotently(t *testing.T) {
	ctx := context.Background()
	pool := integrationTestPool(t)
	productID, key := createIntegrationFixture(t, pool, 1)
	service := NewOrderService(pool)
	input := integrationOrderInput(key+"-mock", productID)
	input.PaymentMethod = "upi"
	input.MockPayment = &MockOrderPayment{
		OrderID:   MockRazorpayOrderPrefix + key,
		PaymentID: "pay_Pitor" + key,
		Amount:    100,
	}
	if _, _, err := service.CreateOrder(ctx, input); !errors.Is(err, ErrMockOrderTotal) {
		t.Fatalf("create order with changed total: %v", err)
	}

	input.MockPayment.Amount = 5_000
	order, created, err := service.CreateOrder(ctx, input)
	if err != nil || !created {
		t.Fatalf("create mock order = %+v, %t, %v", order, created, err)
	}
	if order.Status != "CONFIRMED" || order.PaymentMethod != "upi" || order.TotalAmount != 50 ||
		order.RazorpayOrderID != input.MockPayment.OrderID || order.RazorpayPaymentID != input.MockPayment.PaymentID {
		t.Fatalf("unexpected mock order: %+v", order)
	}
	replay, created, err := service.CreateOrder(ctx, input)
	if err != nil || created || replay.ID != order.ID {
		t.Fatalf("replay mock order = %+v, %t, %v", replay, created, err)
	}
}
