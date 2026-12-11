package handlers

import (
	"errors"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
	"pitor/backend/internal/middleware"
	"pitor/backend/internal/services"
)

type CouponHandlers struct {
	service *services.CouponService
}

func NewCouponHandlers(pool *pgxpool.Pool) *CouponHandlers {
	return &CouponHandlers{service: services.NewCouponService(pool)}
}

func (handlers *CouponHandlers) RegisterRoutes(router gin.IRouter) {
	router.POST("/api/coupons/validate", handlers.Validate)
	admin := router.Group("/api/admin", middleware.AuthRequired(), middleware.AdminOnly())
	admin.GET("/coupons", handlers.List)
	admin.POST("/coupons", handlers.Create)
}

func (handlers *CouponHandlers) Validate(c *gin.Context) {
	var request struct {
		Code     string   `json:"code"`
		Subtotal *float64 `json:"subtotal"`
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 4<<10)
	if err := c.ShouldBindJSON(&request); err != nil || request.Subtotal == nil {
		c.JSON(http.StatusBadRequest, gin.H{"valid": false, "error": "code and subtotal are required"})
		return
	}
	quote, err := handlers.service.Validate(c.Request.Context(), request.Code, *request.Subtotal)
	if err != nil {
		var couponErr services.CouponError
		if errors.As(err, &couponErr) {
			c.JSON(http.StatusBadRequest, gin.H{"valid": false, "error": couponErr.Error()})
			return
		}
		c.Error(err)
		c.JSON(http.StatusInternalServerError, gin.H{"valid": false, "error": "could not validate promo code"})
		return
	}
	c.JSON(http.StatusOK, quote)
}

func (handlers *CouponHandlers) List(c *gin.Context) {
	coupons, err := handlers.service.List(c.Request.Context())
	if err != nil {
		c.Error(err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not load promo codes"})
		return
	}
	c.JSON(http.StatusOK, coupons)
}

func (handlers *CouponHandlers) Create(c *gin.Context) {
	var request struct {
		Code           string    `json:"code"`
		DiscountType   string    `json:"discount_type"`
		DiscountValue  float64   `json:"discount_value"`
		MinOrderAmount float64   `json:"min_order_amount"`
		MaxUses        int       `json:"max_uses"`
		ExpiresAt      time.Time `json:"expires_at"`
		Active         bool      `json:"active"`
	}
	request.Active = true
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 4<<10)
	if err := c.ShouldBindJSON(&request); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid promo code details; expiration must include a timezone"})
		return
	}
	coupon, err := handlers.service.Create(c.Request.Context(), services.Coupon{
		Code: request.Code, DiscountType: request.DiscountType, DiscountValue: request.DiscountValue,
		MinOrderAmount: request.MinOrderAmount, MaxUses: request.MaxUses, ExpiresAt: request.ExpiresAt,
		Active: request.Active,
	})
	var couponErr services.CouponError
	switch {
	case errors.As(err, &couponErr):
		c.JSON(http.StatusBadRequest, gin.H{"error": couponErr.Error()})
	case errors.Is(err, services.ErrCouponExists):
		c.JSON(http.StatusConflict, gin.H{"error": err.Error()})
	case err != nil:
		c.Error(err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not create promo code"})
	default:
		c.JSON(http.StatusCreated, coupon)
	}
}
