package handlers

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"pitor/backend/internal/middleware"
	"pitor/backend/internal/services"
)

var (
	errReviewPurchaseRequired = errors.New("a paid purchase of this product is required")
	errWishlistAccountMissing = errors.New("account no longer exists")
)

type SocialHandlers struct {
	pool *pgxpool.Pool
}

type ProductReview struct {
	ID        int        `json:"id"`
	ProductID int        `json:"product_id"`
	UserID    int        `json:"user_id,omitempty"`
	UserName  string     `json:"user_name"`
	Rating    int        `json:"rating"`
	Comment   string     `json:"comment"`
	CreatedAt *time.Time `json:"created_at,omitempty"`
	IsSample  bool       `json:"is_sample"`
}

const reviewColumns = "id, product_id, user_id, user_name, rating, comment, created_at, is_sample"

func NewSocialHandlers(pool *pgxpool.Pool) *SocialHandlers {
	return &SocialHandlers{pool: pool}
}

func (handlers *SocialHandlers) RegisterRoutes(router gin.IRouter) {
	api := router.Group("/api")
	api.GET("/products/:id/reviews", handlers.GetReviews)
	api.POST("/products/:id/reviews", middleware.AuthRequired(), handlers.SaveReview)

	wishlist := api.Group("/wishlist", middleware.AuthRequired())
	wishlist.GET("", handlers.GetWishlist)
	wishlist.POST("/:productId/toggle", handlers.ToggleWishlist)
}

func (handlers *SocialHandlers) GetReviews(c *gin.Context) {
	productID, ok := socialProductID(c, "id")
	if !ok {
		return
	}

	rows, err := handlers.pool.Query(c.Request.Context(),
		`SELECT `+reviewColumns+` FROM product_reviews
		 WHERE product_id = $1 ORDER BY created_at DESC, id DESC`, productID,
	)
	if err != nil {
		writeSocialError(c, err, "could not load reviews")
		return
	}
	reviews, err := pgx.CollectRows(rows, scanReview)
	if err != nil {
		writeSocialError(c, err, "could not load reviews")
		return
	}
	customerReviews := make([]ProductReview, 0, len(reviews))
	for _, review := range reviews {
		if !review.IsSample {
			customerReviews = append(customerReviews, review)
		}
	}
	if len(customerReviews) > 0 {
		c.JSON(http.StatusOK, customerReviews)
		return
	}

	var sku string
	var profile reviewSampleProfile
	err = handlers.pool.QueryRow(c.Request.Context(), `SELECT p.sku, COALESCE(profile.rating_tenths, 0), COALESCE(profile.review_count, 0)
		FROM products AS p LEFT JOIN catalog_review_profiles AS profile ON profile.sku = p.sku
		WHERE p.id = $1`, productID).Scan(&sku, &profile.ratingTenths, &profile.count)
	if errors.Is(err, pgx.ErrNoRows) {
		c.JSON(http.StatusOK, customerReviews)
		return
	}
	if err != nil {
		writeSocialError(c, err, "could not load reviews")
		return
	}
	c.JSON(http.StatusOK, profile.forSKU(sku).reviews(productID, reviews))
}

func (handlers *SocialHandlers) SaveReview(c *gin.Context) {
	productID, ok := socialProductID(c, "id")
	if !ok {
		return
	}
	var request struct {
		Rating  int    `json:"rating"`
		Comment string `json:"comment"`
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 32<<10)
	if err := c.ShouldBindJSON(&request); err != nil || request.Rating < 1 || request.Rating > 5 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "rating must be an integer from 1 to 5"})
		return
	}
	request.Comment = strings.TrimSpace(request.Comment)
	if utf8.RuneCountInString(request.Comment) > 2000 || strings.ContainsRune(request.Comment, '\x00') {
		c.JSON(http.StatusBadRequest, gin.H{"error": "enter a valid comment of up to 2,000 characters"})
		return
	}

	ctx := c.Request.Context()
	userID := c.GetInt("userID")
	var review ProductReview
	err := pgx.BeginFunc(ctx, handlers.pool, func(tx pgx.Tx) error {
		if err := lockSocialProduct(ctx, tx, productID); err != nil {
			return err
		}

		// Checkout and order history associate guest purchases with the account email.
		// Lock the matching order so a concurrent cancellation cannot invalidate this write.
		var userName string
		err := tx.QueryRow(ctx, `SELECT LEFT(u.name, 100)
			 FROM users AS u
			 JOIN orders AS o ON o.customer_email = u.email
			 JOIN order_items AS oi ON oi.order_id = o.id
			 WHERE u.id = $1 AND oi.product_id = $2
			   AND o.status IN ('PAID', 'PACKED', 'SHIPPED', 'DELIVERED')
			 ORDER BY o.id LIMIT 1 FOR SHARE OF o FOR KEY SHARE OF u`, userID, productID,
		).Scan(&userName)
		if errors.Is(err, pgx.ErrNoRows) {
			return errReviewPurchaseRequired
		}
		if err != nil {
			return err
		}

		rows, err := tx.Query(ctx,
			`INSERT INTO product_reviews (product_id, user_id, user_name, rating, comment)
			 VALUES ($1, $2, $3, $4, $5)
			 ON CONFLICT (product_id, user_id) DO UPDATE
			 SET user_name = EXCLUDED.user_name, rating = EXCLUDED.rating, comment = EXCLUDED.comment
			 RETURNING `+reviewColumns, productID, userID, userName, request.Rating, request.Comment,
		)
		if err != nil {
			return err
		}
		review, err = pgx.CollectExactlyOneRow(rows, scanReview)
		return err
	})
	if err != nil {
		writeSocialError(c, err, "could not save review")
		return
	}
	c.JSON(http.StatusOK, review)
}

func (handlers *SocialHandlers) GetWishlist(c *gin.Context) {
	rows, err := handlers.pool.Query(c.Request.Context(),
		`SELECT `+productColumns+`
		 FROM wishlists AS w
		 JOIN products AS p ON p.id = w.product_id
		 JOIN inventory AS i ON i.product_id = p.id
		 `+productReviewTotals+`
		 WHERE w.user_id = $1 ORDER BY w.created_at DESC, p.id`, c.GetInt("userID"),
	)
	if err != nil {
		writeSocialError(c, err, "could not load wishlist")
		return
	}
	products, err := pgx.CollectRows(rows, scanProduct)
	if err != nil {
		writeSocialError(c, err, "could not load wishlist")
		return
	}
	c.JSON(http.StatusOK, products)
}

func (handlers *SocialHandlers) ToggleWishlist(c *gin.Context) {
	productID, ok := socialProductID(c, "productId")
	if !ok {
		return
	}

	ctx := c.Request.Context()
	userID := c.GetInt("userID")
	wishlisted := false
	err := pgx.BeginFunc(ctx, handlers.pool, func(tx pgx.Tx) error {
		// Serialize toggles for this account, including concurrent saves of an absent row.
		var lockedUserID int
		err := tx.QueryRow(ctx, `SELECT id FROM users WHERE id = $1 FOR NO KEY UPDATE`, userID).Scan(&lockedUserID)
		if errors.Is(err, pgx.ErrNoRows) {
			return errWishlistAccountMissing
		}
		if err != nil {
			return err
		}
		if err := lockSocialProduct(ctx, tx, productID); err != nil {
			return err
		}

		deleted, err := tx.Exec(ctx, `DELETE FROM wishlists WHERE user_id = $1 AND product_id = $2`, userID, productID)
		if err != nil || deleted.RowsAffected() == 1 {
			return err
		}
		_, err = tx.Exec(ctx, `INSERT INTO wishlists (user_id, product_id) VALUES ($1, $2)`, userID, productID)
		wishlisted = err == nil
		return err
	})
	if err != nil {
		writeSocialError(c, err, "could not update wishlist")
		return
	}
	c.JSON(http.StatusOK, gin.H{"product_id": productID, "wishlisted": wishlisted})
}

func scanReview(row pgx.CollectableRow) (ProductReview, error) {
	var review ProductReview
	err := row.Scan(&review.ID, &review.ProductID, &review.UserID, &review.UserName,
		&review.Rating, &review.Comment, &review.CreatedAt, &review.IsSample)
	return review, err
}

func lockSocialProduct(ctx context.Context, tx pgx.Tx, productID int) error {
	var lockedProductID int
	err := tx.QueryRow(ctx, `SELECT id FROM products WHERE id = $1 FOR KEY SHARE`, productID).Scan(&lockedProductID)
	if errors.Is(err, pgx.ErrNoRows) {
		return services.ErrProductNotFound
	}
	return err
}

func socialProductID(c *gin.Context, param string) (int, bool) {
	id, err := strconv.ParseInt(c.Param(param), 10, 32)
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "product ID must be a positive integer"})
		return 0, false
	}
	return int(id), true
}

func writeSocialError(c *gin.Context, err error, message string) {
	switch {
	case errors.Is(err, services.ErrProductNotFound):
		c.JSON(http.StatusNotFound, gin.H{"error": "product not found"})
	case errors.Is(err, errReviewPurchaseRequired):
		c.JSON(http.StatusForbidden, gin.H{"error": errReviewPurchaseRequired.Error()})
	case errors.Is(err, errWishlistAccountMissing):
		c.JSON(http.StatusUnauthorized, gin.H{"error": errWishlistAccountMissing.Error()})
	default:
		c.Error(fmt.Errorf("%s: %w", message, err))
		c.JSON(http.StatusInternalServerError, gin.H{"error": message})
	}
}
