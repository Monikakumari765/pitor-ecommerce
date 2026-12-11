package services

import (
	"context"
	"errors"
	"fmt"
	"math"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

const maxAmountPaise = 9_999_999_999 // NUMERIC(10, 2)

const couponColumns = `id, code, discount_type, discount_value, min_order_amount,
	max_uses, used_count, (expires_at AT TIME ZONE 'UTC'), active`

var (
	couponCodePattern = regexp.MustCompile(`^[A-Z0-9_-]{1,50}$`)
	ErrCouponExists   = errors.New("promo code already exists")
)

type CouponError string

func (err CouponError) Error() string { return string(err) }

type Coupon struct {
	ID             int       `json:"id"`
	Code           string    `json:"code"`
	DiscountType   string    `json:"discount_type"`
	DiscountValue  float64   `json:"discount_value"`
	MinOrderAmount float64   `json:"min_order_amount"`
	MaxUses        int       `json:"max_uses"`
	UsedCount      int       `json:"used_count"`
	ExpiresAt      time.Time `json:"expires_at"`
	Active         bool      `json:"active"`
}

type CouponQuote struct {
	Valid          bool    `json:"valid"`
	Code           string  `json:"code"`
	DiscountAmount float64 `json:"discount_amount"`
	FinalTotal     float64 `json:"final_total"`
}

type CouponService struct {
	pool *pgxpool.Pool
}

func NewCouponService(pool *pgxpool.Pool) *CouponService {
	return &CouponService{pool: pool}
}

func (service *CouponService) Validate(ctx context.Context, code string, subtotal float64) (CouponQuote, error) {
	if !validCouponAmount(subtotal) {
		return CouponQuote{}, CouponError("subtotal must be a non-negative amount within the supported range")
	}

	coupon, err := loadCoupon(ctx, service.pool, code, false)
	if err != nil {
		return CouponQuote{}, err
	}
	subtotalPaise := amountToPaise(subtotal)
	discount, err := coupon.discount(subtotalPaise)
	if err != nil {
		return CouponQuote{}, err
	}
	return CouponQuote{
		Valid: true, Code: coupon.Code,
		DiscountAmount: float64(discount) / 100,
		FinalTotal:     float64(subtotalPaise-discount) / 100,
	}, nil
}

func (service *CouponService) List(ctx context.Context) ([]Coupon, error) {
	rows, err := service.pool.Query(ctx, `SELECT `+couponColumns+` FROM coupons ORDER BY code`)
	if err != nil {
		return nil, fmt.Errorf("list promo codes: %w", err)
	}
	coupons, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Coupon])
	if err != nil {
		return nil, fmt.Errorf("read promo codes: %w", err)
	}
	return coupons, nil
}

func (service *CouponService) Create(ctx context.Context, coupon Coupon) (Coupon, error) {
	coupon.Code = normalizeCouponCode(coupon.Code)
	coupon.DiscountType = strings.ToUpper(strings.TrimSpace(coupon.DiscountType))
	switch {
	case !couponCodePattern.MatchString(coupon.Code):
		return Coupon{}, CouponError("promo code must contain 1–50 letters, numbers, hyphens, or underscores")
	case coupon.DiscountType != "PERCENTAGE" && coupon.DiscountType != "FIXED":
		return Coupon{}, CouponError("discount type must be PERCENTAGE or FIXED")
	case !validCouponAmount(coupon.DiscountValue) || amountToPaise(coupon.DiscountValue) == 0:
		return Coupon{}, CouponError("discount value must be positive and within the supported range")
	case coupon.DiscountType == "PERCENTAGE" && coupon.DiscountValue > 100:
		return Coupon{}, CouponError("percentage discount cannot exceed 100")
	case !validCouponAmount(coupon.MinOrderAmount):
		return Coupon{}, CouponError("minimum subtotal must be a non-negative amount within the supported range")
	case coupon.MaxUses < 1 || coupon.MaxUses > math.MaxInt32:
		return Coupon{}, CouponError("maximum uses must be a positive integer within the supported range")
	case !coupon.ExpiresAt.After(time.Now()):
		return Coupon{}, CouponError("expiration must be in the future")
	}

	saved, err := scanCoupon(service.pool.QueryRow(ctx,
		`INSERT INTO coupons (code, discount_type, discount_value, min_order_amount, max_uses, expires_at, active)
		 VALUES ($1, $2, $3::bigint / 100.0, $4::bigint / 100.0, $5, ($6::timestamptz AT TIME ZONE 'UTC'), $7)
		 RETURNING `+couponColumns,
		coupon.Code, coupon.DiscountType, amountToPaise(coupon.DiscountValue), amountToPaise(coupon.MinOrderAmount),
		coupon.MaxUses, coupon.ExpiresAt, coupon.Active,
	))
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		return Coupon{}, ErrCouponExists
	}
	if err != nil {
		return Coupon{}, fmt.Errorf("create promo code: %w", err)
	}
	return saved, nil
}

func loadCoupon(ctx context.Context, db interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}, code string, lock bool) (Coupon, error) {
	code = normalizeCouponCode(code)
	if !couponCodePattern.MatchString(code) {
		return Coupon{}, CouponError("enter a valid promo code")
	}
	query := `SELECT ` + couponColumns + ` FROM coupons WHERE code = $1`
	if lock {
		query += ` FOR UPDATE`
	}
	coupon, err := scanCoupon(db.QueryRow(ctx, query, code))
	if errors.Is(err, pgx.ErrNoRows) {
		return Coupon{}, CouponError("promo code was not found")
	}
	if err != nil {
		return Coupon{}, fmt.Errorf("load promo code: %w", err)
	}
	return coupon, nil
}

func scanCoupon(row pgx.Row) (Coupon, error) {
	var coupon Coupon
	err := row.Scan(&coupon.ID, &coupon.Code, &coupon.DiscountType, &coupon.DiscountValue,
		&coupon.MinOrderAmount, &coupon.MaxUses, &coupon.UsedCount, &coupon.ExpiresAt, &coupon.Active)
	return coupon, err
}

func (coupon Coupon) discount(subtotal int64) (int64, error) {
	switch {
	case !coupon.Active:
		return 0, CouponError("promo code is inactive")
	case !coupon.ExpiresAt.After(time.Now()):
		return 0, CouponError("promo code has expired")
	case coupon.UsedCount >= coupon.MaxUses:
		return 0, CouponError("promo code has reached its usage limit")
	case subtotal < amountToPaise(coupon.MinOrderAmount):
		return 0, CouponError(fmt.Sprintf("promo code requires a subtotal of at least ₹%.2f", coupon.MinOrderAmount))
	}

	value := amountToPaise(coupon.DiscountValue)
	if coupon.DiscountType == "PERCENTAGE" {
		return (subtotal*value + 5_000) / 10_000, nil
	}
	return min(value, subtotal), nil
}

func normalizeCouponCode(code string) string { return strings.ToUpper(strings.TrimSpace(code)) }

func validCouponAmount(amount float64) bool {
	return amount >= 0 && amount <= float64(maxAmountPaise)/100
}

func amountToPaise(amount float64) int64 { return int64(math.Round(amount * 100)) }
