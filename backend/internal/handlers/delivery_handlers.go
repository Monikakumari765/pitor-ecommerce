package handlers

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"pitor/backend/internal/middleware"
)

var indianPincode = regexp.MustCompile(`^[1-9][0-9]{5}$`)
var addressPhone = regexp.MustCompile(`^\+?[0-9][0-9 ()-]{6,19}$`)
var errPincodeNotFound = errors.New("postal PIN code not found")

const postalPincodeURL = "https://api.postalpincode.in/pincode/"
const pincodeVerificationError = "Unable to verify pincode right now. Please try again."

type DeliveryHandlers struct {
	pool         *pgxpool.Pool
	postalClient *http.Client
}

func NewDeliveryHandlers(pool *pgxpool.Pool) *DeliveryHandlers {
	transport := http.DefaultTransport.(*http.Transport).Clone()
	// The postal endpoint can cancel HTTP/2 streams. Use HTTP/1.1 for its requests.
	transport.ForceAttemptHTTP2 = false
	transport.TLSNextProto = map[string]func(string, *tls.Conn) http.RoundTripper{}
	transport.TLSClientConfig = &tls.Config{NextProtos: []string{"http/1.1"}, MinVersion: tls.VersionTLS12}
	return &DeliveryHandlers{pool: pool, postalClient: &http.Client{Transport: transport, Timeout: 5 * time.Second}}
}

func (h *DeliveryHandlers) RegisterRoutes(router gin.IRouter) {
	api := router.Group("/api")
	api.GET("/delivery-zones/:pincode", h.getZone)
	api.GET("/addresses", middleware.AuthRequired(), h.listAddresses)
	api.POST("/addresses", middleware.AuthRequired(), h.createAddress)
}

func (h *DeliveryHandlers) getZone(c *gin.Context) {
	pincode := c.Param("pincode")
	if !indianPincode.MatchString(pincode) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Please enter a valid 6-digit Indian pincode."})
		return
	}
	district, state, err := h.lookupPincode(c.Request.Context(), pincode)
	if errors.Is(err, errPincodeNotFound) {
		c.JSON(http.StatusNotFound, gin.H{"code": "PINCODE_NOT_FOUND", "error": "Delivery is unavailable for this pincode."})
		return
	}
	if err != nil {
		_ = c.Error(fmt.Errorf("verify postal PIN code: %w", err))
		c.JSON(http.StatusBadGateway, gin.H{"error": pincodeVerificationError})
		return
	}

	result := gin.H{"pincode": pincode, "city": district, "district": district, "state": state, "eta_minutes": nil,
		"express_available": false, "delivery_label": "3–5 business days",
		"minimum_delivery_days": 3, "maximum_delivery_days": 5, "cod_available": true}

	// Local zones supply an optional express ETA after postal validation succeeds.
	ctx, cancel := context.WithTimeout(c.Request.Context(), time.Second)
	defer cancel()
	var minutes int
	err = h.pool.QueryRow(ctx, `SELECT eta_minutes FROM delivery_zones
		WHERE pincode = $1 AND express_available`, pincode).Scan(&minutes)
	if err == nil {
		result["eta_minutes"] = minutes
		result["express_available"] = true
		result["delivery_label"] = fmt.Sprintf("%d mins", minutes)
		result["minimum_delivery_days"] = 0
		result["maximum_delivery_days"] = 0
	} else if !errors.Is(err, pgx.ErrNoRows) {
		_ = c.Error(fmt.Errorf("load optional express estimate: %w", err))
	}
	c.JSON(http.StatusOK, result)
}

func (h *DeliveryHandlers) lookupPincode(ctx context.Context, pincode string) (string, string, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, postalPincodeURL+pincode, nil)
	if err != nil {
		return "", "", err
	}
	request.Header.Set("Accept", "application/json")
	request.Header.Set("User-Agent", "Pitor Delivery")
	response, err := h.postalClient.Do(request)
	if err != nil {
		return "", "", err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return "", "", fmt.Errorf("postal PIN code lookup returned HTTP %d", response.StatusCode)
	}

	var results []struct {
		Status     string
		PostOffice []struct {
			District string
			State    string
		}
	}
	if err := json.NewDecoder(io.LimitReader(response.Body, 1<<20)).Decode(&results); err != nil {
		return "", "", err
	}
	if len(results) > 0 {
		result := results[0]
		if result.Status == "Error" {
			return "", "", errPincodeNotFound
		}
		if result.Status == "Success" && len(result.PostOffice) > 0 {
			district := strings.TrimSpace(result.PostOffice[0].District)
			state := strings.TrimSpace(result.PostOffice[0].State)
			if district != "" && state != "" {
				return district, state, nil
			}
		}
	}
	return "", "", errors.New("postal PIN code lookup returned incomplete information")
}

type savedAddress struct {
	ID          int    `json:"id"`
	Label       string `json:"label"`
	FullName    string `json:"full_name"`
	Phone       string `json:"phone"`
	AddressLine string `json:"address_line"`
	City        string `json:"city"`
	Pincode     string `json:"pincode"`
	IsDefault   bool   `json:"is_default"`
}

func (h *DeliveryHandlers) listAddresses(c *gin.Context) {
	c.Header("Cache-Control", "private, no-store")
	rows, err := h.pool.Query(c.Request.Context(), `SELECT id, label, full_name, phone, address_line, city, pincode, is_default
		FROM user_addresses WHERE user_id = $1 ORDER BY is_default DESC, id DESC`, c.GetInt("userID"))
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Could not load saved addresses."})
		return
	}
	addresses, err := pgx.CollectRows(rows, pgx.RowToStructByPos[savedAddress])
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Could not load saved addresses."})
		return
	}
	c.JSON(http.StatusOK, addresses)
}

func (h *DeliveryHandlers) createAddress(c *gin.Context) {
	c.Header("Cache-Control", "private, no-store")
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 8192)
	var address savedAddress
	if err := c.ShouldBindJSON(&address); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Enter a valid address."})
		return
	}
	for _, field := range []struct {
		value *string
		max   int
	}{{&address.Label, 30}, {&address.FullName, 100}, {&address.Phone, 20},
		{&address.AddressLine, 500}, {&address.City, 100}, {&address.Pincode, 6}} {
		*field.value = strings.TrimSpace(*field.value)
		if *field.value == "" || utf8.RuneCountInString(*field.value) > field.max {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Fill in all address fields within their length limits."})
			return
		}
	}
	if !indianPincode.MatchString(address.Pincode) || !addressPhone.MatchString(address.Phone) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Enter a valid phone number and six-digit Indian pincode."})
		return
	}
	userID := c.GetInt("userID")
	err := pgx.BeginFunc(c.Request.Context(), h.pool, func(tx pgx.Tx) error {
		ctx := c.Request.Context()
		var lockedUser int
		if err := tx.QueryRow(ctx, "SELECT id FROM users WHERE id = $1 FOR UPDATE", userID).Scan(&lockedUser); err != nil {
			return err
		}
		if address.IsDefault {
			if _, err := tx.Exec(ctx, "UPDATE user_addresses SET is_default = FALSE WHERE user_id = $1 AND is_default", userID); err != nil {
				return err
			}
		} else if err := tx.QueryRow(ctx, "SELECT NOT EXISTS (SELECT 1 FROM user_addresses WHERE user_id = $1)", userID).Scan(&address.IsDefault); err != nil {
			return err
		}
		return tx.QueryRow(ctx, `INSERT INTO user_addresses (user_id, label, full_name, phone, address_line, city, pincode, is_default)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`, userID, address.Label,
			address.FullName, address.Phone, address.AddressLine, address.City, address.Pincode, address.IsDefault).Scan(&address.ID)
	})
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Could not save the address."})
		return
	}
	c.JSON(http.StatusCreated, address)
}
