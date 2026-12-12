package services

import (
	"context"
	"testing"
	"time"
)

func TestShippingFeePaise(t *testing.T) {
	for _, test := range []struct{ subtotal, fee int64 }{
		{0, 0}, {1, 4900}, {49899, 4900}, {49900, 0}, {49901, 0},
	} {
		if fee := shippingFeePaise(test.subtotal); fee != test.fee {
			t.Errorf("shippingFeePaise(%d) = %d, want %d", test.subtotal, fee, test.fee)
		}
	}
}

func TestOrderShippingWithFullyDiscountedMerchandise(t *testing.T) {
	pool := integrationTestPool(t)
	ctx := context.Background()
	for _, test := range []struct {
		name   string
		price  float64
		fee    float64
		status string
	}{
		{"one paise below free delivery", 498.99, 49, "PENDING"},
		{"at the free delivery threshold", 499, 0, "PAID"},
	} {
		t.Run(test.name, func(t *testing.T) {
			product, key := createIntegrationFixture(t, pool, 1)
			if _, err := pool.Exec(ctx, `UPDATE products SET price = $1 WHERE id = $2`, test.price, product); err != nil {
				t.Fatal(err)
			}
			coupon, err := NewCouponService(pool).Create(ctx, Coupon{
				Code: key, DiscountType: "PERCENTAGE", DiscountValue: 100,
				MaxUses: 1, ExpiresAt: time.Now().Add(time.Hour), Active: true,
			})
			if err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _, _ = pool.Exec(ctx, `DELETE FROM coupons WHERE id = $1`, coupon.ID) })
			input := integrationOrderInput(key+"-shipping", product)
			input.CouponCode = coupon.Code
			order, created, err := NewOrderService(pool).CreateOrder(ctx, input)
			if err != nil || !created || order.ShippingFee != test.fee || order.TotalAmount != test.fee || order.Status != test.status {
				t.Fatalf("CreateOrder() = (%+v, %t, %v), want %s with %.2f shipping and total", order, created, err, test.status, test.fee)
			}
		})
	}
}
