package services

import (
	"context"
	"errors"
	"testing"
	"time"
)

func TestBundleProductsRequireDistinctAvailableQuantities(t *testing.T) {
	quantities := map[int]int{1: 2, 2: 1, 3: 2, 4: 1}
	for _, test := range []struct {
		name    string
		bundles [][]int
		valid   bool
	}{
		{"ordinary cart", nil, true},
		{"multiple complete bundles", [][]int{{1, 2, 3}, {1, 3, 4}}, true},
		{"incomplete", [][]int{{1, 2}}, false},
		{"repeated product", [][]int{{1, 1, 2}}, false},
		{"missing product", [][]int{{1, 2, 5}}, false},
		{"quantity reused", [][]int{{1, 2, 3}, {1, 2, 3}}, false},
	} {
		t.Run(test.name, func(t *testing.T) {
			err := validateBundleProducts(test.bundles, quantities)
			if (test.valid && err != nil) || (!test.valid && !errors.Is(err, ErrInvalidBundle)) {
				t.Fatalf("validateBundleProducts() = %v, want valid = %t", err, test.valid)
			}
		})
	}
}

func TestBundleDiscountPersistsWithCouponAndIdempotentReplay(t *testing.T) {
	pool := integrationTestPool(t)
	ctx := context.Background()
	first, key := createIntegrationFixture(t, pool, 2)
	second, _ := createIntegrationFixture(t, pool, 2)
	third, _ := createIntegrationFixture(t, pool, 2)
	if _, err := pool.Exec(ctx, `UPDATE products SET price = 1.10 WHERE id = $1`, third); err != nil {
		t.Fatal(err)
	}

	coupons := NewCouponService(pool)
	coupon, err := coupons.Create(ctx, Coupon{
		Code: key, DiscountType: "PERCENTAGE", DiscountValue: 10,
		MinOrderAmount: 1, MaxUses: 1, ExpiresAt: time.Now().Add(time.Hour), Active: true,
	})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(ctx, `DELETE FROM orders WHERE idempotency_key = $1`, key+"-bundle")
		_, _ = pool.Exec(ctx, `DELETE FROM coupons WHERE id = $1`, coupon.ID)
	})

	items := []ReservationItem{{ProductID: first, Quantity: 2}, {ProductID: second, Quantity: 1}, {ProductID: third, Quantity: 1}}
	input := integrationOrderInput(key+"-bundle", first)
	reservations, err := NewReservationService(pool).ReserveStock(ctx, items, input.CustomerEmail)
	if err != nil {
		t.Fatal(err)
	}
	input.Items = nil
	for _, item := range items {
		input.Items = append(input.Items, CreateOrderItemInput(item))
	}
	for _, reservation := range reservations {
		input.ReservationIDs = append(input.ReservationIDs, reservation.ReservationID)
	}
	input.BundleProductIDs = [][]int{{first, second, third}}
	input.CouponCode = coupon.Code

	orders := NewOrderService(pool)
	order, created, err := orders.CreateOrder(ctx, input)
	// 4.10 subtotal, 0.83 combined discounts, then 49.00 shipping.
	if err != nil || !created || order.TotalAmount != 52.27 || order.ShippingFee != 49 || order.DiscountAmount != 0.83 || order.CouponCode != coupon.Code {
		t.Fatalf("CreateOrder() = (%+v, %t, %v), want a 52.27 total with 0.83 discount and 49.00 shipping", order, created, err)
	}

	replay, created, err := orders.CreateOrder(ctx, input)
	if err != nil || created || replay.ID != order.ID || replay.TotalAmount != order.TotalAmount || replay.ShippingFee != order.ShippingFee {
		t.Fatalf("replay = (%+v, %t, %v), want original order", replay, created, err)
	}
}
