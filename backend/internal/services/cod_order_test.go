package services

import (
	"context"
	"testing"
)

func TestCashOnDeliveryIsConfirmedWithoutOnlinePayment(t *testing.T) {
	ctx := context.Background()
	pool := integrationTestPool(t)
	productID, key := createIntegrationFixture(t, pool, 3)
	service := NewOrderService(pool)
	input := integrationOrderInput(key+"-cod", productID)
	input.PaymentMethod = "cod"
	input.DeliveryETA = "1–2 days"

	order, created, err := service.CreateOrder(ctx, input)
	if err != nil || !created {
		t.Fatalf("create COD order = %+v, %t, %v", order, created, err)
	}
	if order.Status != "CONFIRMED" || order.PaymentMethod != "cod" || order.RazorpayPaymentID != "" || order.DeliveryETA != input.DeliveryETA {
		t.Fatalf("unexpected COD order: %+v", order)
	}
	replay, created, err := service.CreateOrder(ctx, input)
	if err != nil || created || replay.ID != order.ID {
		t.Fatalf("replay COD order = %+v, %t, %v", replay, created, err)
	}
	packed, err := service.UpdateOrderStatus(ctx, order.ID, "PACKED")
	if err != nil || packed.Status != "PACKED" {
		t.Fatalf("pack COD order = %+v, %v", packed, err)
	}
}
