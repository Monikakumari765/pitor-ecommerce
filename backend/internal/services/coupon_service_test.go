package services

import (
	"context"
	"errors"
	"testing"
	"time"
)

func TestConcurrentCouponRedemption(t *testing.T) {
	pool := integrationTestPool(t)
	ctx := context.Background()
	coupons := NewCouponService(pool)
	orders := NewOrderService(pool)
	firstProduct, firstKey := createIntegrationFixture(t, pool, 2)
	secondProduct, secondKey := createIntegrationFixture(t, pool, 2)

	coupon, err := coupons.Create(ctx, Coupon{
		Code: firstKey, DiscountType: "PERCENTAGE", DiscountValue: 12.5,
		MinOrderAmount: 1, MaxUses: 1, ExpiresAt: time.Now().Add(time.Hour), Active: true,
	})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = pool.Exec(ctx, `DELETE FROM coupons WHERE id = $1`, coupon.ID) })

	quote, err := coupons.Validate(ctx, firstKey, 1)
	if err != nil || quote.DiscountAmount != 0.13 || quote.FinalTotal != 0.87 {
		t.Fatalf("Validate() = (%+v, %v), want a rounded 13-paise discount", quote, err)
	}

	inputs := []CreateOrderInput{
		integrationOrderInput(firstKey+"-coupon", firstProduct),
		integrationOrderInput(secondKey+"-coupon", secondProduct),
	}
	type result struct {
		input CreateOrderInput
		checkoutResult
	}
	results := make(chan result, len(inputs))
	start := make(chan struct{})
	for _, input := range inputs {
		input.CouponCode = firstKey
		go func() {
			<-start
			order, created, err := orders.CreateOrder(ctx, input)
			results <- result{input: input, checkoutResult: checkoutResult{order: order, created: created, err: err}}
		}()
	}
	close(start)

	var winner result
	rejections := 0
	for range inputs {
		outcome := <-results
		switch {
		case outcome.err == nil && outcome.created:
			winner = outcome
		case outcome.err != nil:
			var couponErr CouponError
			if !errors.As(outcome.err, &couponErr) || couponErr.Error() != "promo code has reached its usage limit" {
				t.Fatalf("losing order error = %v, want usage limit error", outcome.err)
			}
			var available int
			if err := pool.QueryRow(ctx, `SELECT available_stock FROM inventory WHERE product_id = $1`,
				outcome.input.Items[0].ProductID).Scan(&available); err != nil || available != 2 {
				t.Fatalf("losing order stock = (%d, %v), want 2", available, err)
			}
			rejections++
		default:
			t.Fatal("unexpected pre-existing order")
		}
	}
	if rejections != 1 || winner.order.CouponCode != coupon.Code ||
		winner.order.DiscountAmount != quote.DiscountAmount || winner.order.TotalAmount != 49.87 || winner.order.ShippingFee != 49 {
		t.Fatalf("redemption results = %d rejected, order %+v", rejections, winner.order)
	}

	replayed, created, err := orders.CreateOrder(ctx, winner.input)
	if err != nil || created || replayed.ID != winner.order.ID || replayed.DiscountAmount != quote.DiscountAmount {
		t.Fatalf("replayed order = (%+v, %t, %v), want original order", replayed, created, err)
	}
	var usedCount int
	if err := pool.QueryRow(ctx, `SELECT used_count FROM coupons WHERE id = $1`, coupon.ID).Scan(&usedCount); err != nil || usedCount != 1 {
		t.Fatalf("used_count = (%d, %v), want 1", usedCount, err)
	}
}
