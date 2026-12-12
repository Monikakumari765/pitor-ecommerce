package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"golang.org/x/time/rate"
)

const postalAPI = "https://api.postalpincode.in"
const nominatimReverseURL = "https://nominatim.openstreetmap.org/reverse"

var postalSearchText = regexp.MustCompile(`^[\p{L}\p{M}\p{N} .,'’()-]+$`)
var postalSearchNumber = regexp.MustCompile(`^[0-9]+$`)

type postalOffice struct {
	Name     string
	District string
	State    string
	Pincode  string
}

type deliveryLocation struct {
	Area    string `json:"area"`
	City    string `json:"city"`
	State   string `json:"state"`
	Pincode string `json:"pincode"`
}

func (h *DeliveryHandlers) postalOffices(ctx context.Context, path string) ([]postalOffice, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, postalAPI+path, nil)
	if err != nil {
		return nil, err
	}
	request.Header.Set("Accept", "application/json")
	request.Header.Set("User-Agent", "Pitor Delivery")
	response, err := h.postalClient.Do(request)
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("postal lookup returned HTTP %d", response.StatusCode)
	}
	var results []struct {
		Status     string
		Message    string
		PostOffice []postalOffice
	}
	if err := json.NewDecoder(io.LimitReader(response.Body, 1<<20)).Decode(&results); err != nil {
		return nil, err
	}
	if len(results) > 0 {
		result := results[0]
		if result.Status == "Error" && len(result.PostOffice) == 0 && strings.EqualFold(strings.TrimSpace(result.Message), "No records found") {
			return nil, errPincodeNotFound
		}
		if result.Status == "Success" && len(result.PostOffice) > 0 {
			return result.PostOffice, nil
		}
	}
	return nil, errors.New("postal lookup returned incomplete information")
}

func (h *DeliveryHandlers) lookupPincode(ctx context.Context, pincode string) (string, string, error) {
	offices, err := h.postalOffices(ctx, "/pincode/"+pincode)
	if err != nil {
		return "", "", err
	}
	for _, office := range offices {
		district := strings.TrimSpace(office.District)
		state := strings.TrimSpace(office.State)
		if district != "" && state != "" {
			return district, state, nil
		}
	}
	return "", "", errors.New("postal lookup returned incomplete information")
}

func (h *DeliveryHandlers) searchLocations(c *gin.Context) {
	query := strings.TrimSpace(c.Query("q"))
	isPincode := indianPincode.MatchString(query)
	path := "/postoffice/" + url.PathEscape(query)
	switch {
	case isPincode:
		path = "/pincode/" + query
	case postalSearchNumber.MatchString(query):
		c.JSON(http.StatusBadRequest, gin.H{"error": "Please enter a valid 6-digit Indian pincode."})
		return
	case utf8.RuneCountInString(query) < 3 || utf8.RuneCountInString(query) > 80 || !postalSearchText.MatchString(query):
		c.JSON(http.StatusBadRequest, gin.H{"error": "Enter a six-digit pincode or at least three letters of an area or city."})
		return
	}
	offices, err := h.postalOffices(c.Request.Context(), path)
	matches := make([]deliveryLocation, 0, 8)
	if errors.Is(err, errPincodeNotFound) {
		if isPincode {
			pincodeNotFound(c)
		} else {
			c.JSON(http.StatusOK, matches)
		}
		return
	}
	if err != nil {
		c.JSON(http.StatusBadGateway, gin.H{"error": "Could not search delivery locations. Try again."})
		return
	}

	seen := make(map[deliveryLocation]bool)
	for _, office := range offices {
		pincode := office.Pincode
		if pincode == "" && isPincode {
			pincode = query
		}
		match := deliveryLocation{
			Area: strings.TrimSpace(office.Name), City: strings.TrimSpace(office.District),
			State: strings.TrimSpace(office.State), Pincode: pincode,
		}
		if !indianPincode.MatchString(match.Pincode) || match.City == "" || match.State == "" || seen[match] {
			continue
		}
		seen[match] = true
		matches = append(matches, match)
		if len(matches) == cap(matches) {
			break
		}
	}
	c.JSON(http.StatusOK, matches)
}

type locationGeocoder struct {
	client   *http.Client
	endpoint string
	limiter  *rate.Limiter
	mu       sync.Mutex
	cache    map[string]cachedLocation
}

type cachedLocation struct {
	location deliveryLocation
	expires  time.Time
}

func newLocationGeocoder() *locationGeocoder {
	endpoint := strings.TrimSpace(os.Getenv("NOMINATIM_REVERSE_URL"))
	if endpoint == "" {
		endpoint = nominatimReverseURL
	}
	return &locationGeocoder{
		client: &http.Client{Timeout: 5 * time.Second}, endpoint: endpoint,
		limiter: rate.NewLimiter(1, 1), cache: make(map[string]cachedLocation),
	}
}

func (h *DeliveryHandlers) reverseLocation(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 512)
	var coordinates struct {
		Latitude  *float64 `json:"latitude"`
		Longitude *float64 `json:"longitude"`
	}
	if err := c.ShouldBindJSON(&coordinates); err != nil || coordinates.Latitude == nil || coordinates.Longitude == nil ||
		math.Abs(*coordinates.Latitude) > 90 || math.Abs(*coordinates.Longitude) > 180 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Could not read your location. Search by area or pincode instead."})
		return
	}
	lat := strconv.FormatFloat(*coordinates.Latitude, 'f', 3, 64)
	lon := strconv.FormatFloat(*coordinates.Longitude, 'f', 3, 64)
	location, status := h.geocoder.reverse(c.Request.Context(), lat, lon)
	switch status {
	case http.StatusOK:
		c.JSON(status, location)
	case http.StatusTooManyRequests:
		c.Header("Retry-After", "1")
		c.JSON(status, gin.H{"error": "Location detection is busy. Try again or search by area or pincode."})
	case http.StatusNotFound:
		c.JSON(status, gin.H{"error": "We couldn't find an Indian pincode for this location. Search by area or pincode.", "city": location.City})
	default:
		c.JSON(status, gin.H{"error": "Could not detect your address. Search by area or pincode instead."})
	}
}

func (g *locationGeocoder) reverse(ctx context.Context, lat, lon string) (deliveryLocation, int) {
	key := lat + "," + lon
	g.mu.Lock()
	cached, found := g.cache[key]
	g.mu.Unlock()
	if found && time.Now().Before(cached.expires) {
		return cached.location, geocodingStatus(cached.location)
	}
	if !g.limiter.Allow() {
		return deliveryLocation{}, http.StatusTooManyRequests
	}
	endpoint, err := url.Parse(g.endpoint)
	if err != nil {
		return deliveryLocation{}, http.StatusBadGateway
	}
	query := endpoint.Query()
	query.Set("format", "jsonv2")
	query.Set("lat", lat)
	query.Set("lon", lon)
	query.Set("zoom", "16")
	query.Set("accept-language", "en")
	endpoint.RawQuery = query.Encode()
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint.String(), nil)
	if err != nil {
		return deliveryLocation{}, http.StatusBadGateway
	}
	request.Header.Set("User-Agent", "Pitor Storefront Delivery (https://frontend-ropi.vercel.app)")
	request.Header.Set("Accept", "application/json")
	response, err := g.client.Do(request)
	if err != nil {
		return deliveryLocation{}, http.StatusBadGateway
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return deliveryLocation{}, http.StatusBadGateway
	}
	var result struct {
		Address map[string]string
	}
	if err := json.NewDecoder(io.LimitReader(response.Body, 64<<10)).Decode(&result); err != nil {
		return deliveryLocation{}, http.StatusBadGateway
	}
	address := result.Address
	location := deliveryLocation{}
	if strings.EqualFold(address["country_code"], "in") {
		location = deliveryLocation{
			Area:  firstAddressField(address, "suburb", "neighbourhood", "city_district", "village", "town"),
			City:  firstAddressField(address, "city", "town", "municipality", "village", "county", "state_district"),
			State: strings.TrimSpace(address["state"]), Pincode: strings.TrimSpace(address["postcode"]),
		}
	}
	g.mu.Lock()
	if len(g.cache) >= 256 {
		clear(g.cache)
	}
	g.cache[key] = cachedLocation{location, time.Now().Add(time.Hour)}
	g.mu.Unlock()
	return location, geocodingStatus(location)
}

func geocodingStatus(location deliveryLocation) int {
	if !indianPincode.MatchString(location.Pincode) {
		return http.StatusNotFound
	}
	return http.StatusOK
}

func firstAddressField(address map[string]string, keys ...string) string {
	for _, key := range keys {
		if value := strings.TrimSpace(address[key]); value != "" {
			return value
		}
	}
	return ""
}
