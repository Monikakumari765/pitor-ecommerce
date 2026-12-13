package handlers

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"math"
	"net/http"
	"net/mail"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"pitor/backend/internal/middleware"
)

const ProductRequestBrowserKeyHeader = "X-Product-Request-Key"

type productRequestDetails struct {
	ProductName  string   `json:"product_name"`
	Category     string   `json:"category"`
	MaxBudget    *float64 `json:"max_budget"`
	Details      string   `json:"details"`
	ContactEmail string   `json:"contact_email"`
}

type productRequest struct {
	ID string `json:"id"`
	productRequestDetails
	Status    string    `json:"status"`
	CreatedAt time.Time `json:"created_at"`
}

const productRequestColumns = "id::text, product_name, category, max_budget, details, contact_email, status, created_at"

func RegisterProductRequestRoutes(router gin.IRouter, pool *pgxpool.Pool) {
	requiredAuth := middleware.AuthRequired()
	requests := router.Group("/api/product-requests", func(c *gin.Context) {
		c.Header("Cache-Control", "private, no-store")
		if c.GetHeader("Authorization") != "" {
			requiredAuth(c)
			return
		}
		c.Next()
	})
	requests.POST("", func(c *gin.Context) { createProductRequest(c, pool) })
	requests.GET("", func(c *gin.Context) { listProductRequests(c, pool) })
}

func productRequestOwner(c *gin.Context) (userID *int, browserHash []byte, ok bool) {
	if id := c.GetInt("userID"); id > 0 {
		return &id, nil, true
	}

	browserKey := c.GetHeader(ProductRequestBrowserKeyHeader)
	if len(browserKey) == 64 {
		if key, err := hex.DecodeString(browserKey); err == nil {
			hash := sha256.Sum256(key)
			return nil, hash[:], true
		}
	}
	c.JSON(http.StatusUnauthorized, gin.H{"error": "Sign in or use your browser’s request history."})
	return nil, nil, false
}

func createProductRequest(c *gin.Context, pool *pgxpool.Pool) {
	userID, browserHash, ok := productRequestOwner(c)
	if !ok {
		return
	}

	var input struct {
		ID string `json:"id"`
		productRequestDetails
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 16<<10)
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Enter valid product request details."})
		return
	}
	var requestID pgtype.UUID
	if input.ID != "" && requestID.Scan(input.ID) != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid product request ID."})
		return
	}
	input.ProductName = strings.TrimSpace(input.ProductName)
	input.Details = strings.TrimSpace(input.Details)
	if input.ProductName == "" || utf8.RuneCountInString(input.ProductName) > 160 ||
		utf8.RuneCountInString(input.Details) > 2000 ||
		strings.ContainsRune(input.ProductName, 0) || strings.ContainsRune(input.Details, 0) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Enter a product name up to 160 characters and details up to 2,000 characters."})
		return
	}

	switch input.Category {
	case "Apparel & Wardrobe", "Everyday Carry & Accessories", "Home & Living", "Wellness & Personal Care", "Other":
	default:
		c.JSON(http.StatusBadRequest, gin.H{"error": "Choose a product category."})
		return
	}
	if input.MaxBudget != nil {
		amount := *input.MaxBudget
		if amount <= 0 || amount > 1_000_000 || math.Abs(amount*100-math.Round(amount*100)) > 0.000001 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Enter a positive budget up to ₹10,00,000 with at most two decimal places."})
			return
		}
	}

	email := strings.ToLower(strings.TrimSpace(input.ContactEmail))
	if userID != nil {
		email, ok = authenticatedEmail(c, pool)
		if !ok {
			return
		}
	}
	address, err := mail.ParseAddress(email)
	if err != nil || address.Address != email || len(email) > 320 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Enter a valid contact email."})
		return
	}

	row := pool.QueryRow(c.Request.Context(), `
		INSERT INTO product_requests (id, user_id, browser_key_hash, product_name, category, max_budget, details, contact_email)
		VALUES (COALESCE($1::uuid, gen_random_uuid()), $2, $3, $4, $5, $6, $7, $8)
		ON CONFLICT (id) DO UPDATE SET id = EXCLUDED.id
		WHERE product_requests.user_id = EXCLUDED.user_id OR product_requests.browser_key_hash = EXCLUDED.browser_key_hash
		RETURNING `+productRequestColumns,
		requestID, userID, browserHash, input.ProductName, input.Category, input.MaxBudget, input.Details, email)
	result, err := scanProductRequest(row)
	if errors.Is(err, pgx.ErrNoRows) {
		c.JSON(http.StatusConflict, gin.H{"error": "This product request ID could not be reused."})
		return
	}
	if err != nil {
		_ = c.Error(err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Could not save your product request."})
		return
	}
	c.JSON(http.StatusCreated, result)
}

func listProductRequests(c *gin.Context, pool *pgxpool.Pool) {
	userID, browserHash, ok := productRequestOwner(c)
	if !ok {
		return
	}
	rows, err := pool.Query(c.Request.Context(), `SELECT `+productRequestColumns+`
		FROM product_requests WHERE user_id = $1 OR browser_key_hash = $2
		ORDER BY created_at DESC, id DESC`, userID, browserHash)
	if err != nil {
		_ = c.Error(err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Could not load your product requests."})
		return
	}
	requests, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (productRequest, error) {
		return scanProductRequest(row)
	})
	if err != nil {
		_ = c.Error(err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Could not load your product requests."})
		return
	}
	c.JSON(http.StatusOK, requests)
}

func scanProductRequest(row interface{ Scan(...any) error }) (productRequest, error) {
	var request productRequest
	err := row.Scan(&request.ID, &request.ProductName, &request.Category, &request.MaxBudget,
		&request.Details, &request.ContactEmail, &request.Status, &request.CreatedAt)
	return request, err
}
