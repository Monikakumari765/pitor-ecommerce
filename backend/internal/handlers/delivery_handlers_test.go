package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

type postalTestTransport func(*http.Request) (*http.Response, error)

func (transport postalTestTransport) RoundTrip(request *http.Request) (*http.Response, error) {
	return transport(request)
}

func TestLookupPincode(t *testing.T) {
	tests := []struct {
		name     string
		body     string
		status   int
		failure  error
		district string
		state    string
		notFound bool
	}{
		{
			name:     "Indore pincode using the first post office",
			body:     `[{"Status":"Success","PostOffice":[{"District":"Indore","State":"Madhya Pradesh"},{"District":"Other","State":"Other"}]}]`,
			status:   http.StatusOK,
			district: "Indore",
			state:    "Madhya Pradesh",
		},
		{
			name:     "no postal records",
			body:     `[{"Status":"Error","Message":"No records found","PostOffice":null}]`,
			status:   http.StatusOK,
			notFound: true,
		},
		{name: "postal service error", body: `[{"Status":"Error","Message":"Service unavailable","PostOffice":null}]`, status: http.StatusOK},
		{name: "empty post offices", body: `[{"Status":"Success","PostOffice":[]}]`, status: http.StatusOK},
		{name: "missing state", body: `[{"Status":"Success","PostOffice":[{"District":"Indore"}]}]`, status: http.StatusOK},
		{name: "invalid JSON", body: `<html>Unavailable</html>`, status: http.StatusOK},
		{name: "HTTP 404 without a postal result", status: http.StatusNotFound},
		{name: "network error", failure: errors.New("network unavailable")},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			handler := NewDeliveryHandlers(nil)
			handler.postalClient.Transport = postalTestTransport(func(request *http.Request) (*http.Response, error) {
				if request.Method != http.MethodGet || request.URL.String() != "https://api.postalpincode.in/pincode/452020" {
					t.Fatalf("unexpected postal lookup: %s %s", request.Method, request.URL)
				}
				if test.failure != nil {
					return nil, test.failure
				}
				return &http.Response{StatusCode: test.status, Body: io.NopCloser(strings.NewReader(test.body))}, nil
			})

			district, state, err := handler.lookupPincode(context.Background(), "452020")
			if district != test.district || state != test.state {
				t.Fatalf("lookup returned %q, %q, want %q, %q", district, state, test.district, test.state)
			}
			if (err == nil) != (test.district != "") || errors.Is(err, errPincodeNotFound) != test.notFound {
				t.Fatalf("unexpected lookup error: %v", err)
			}
		})
	}
}

func TestDeliveryZoneErrorResponses(t *testing.T) {
	handler := NewDeliveryHandlers(nil)
	handler.postalClient.Transport = postalTestTransport(func(request *http.Request) (*http.Response, error) {
		switch request.URL.Path {
		case "/pincode/999999":
			return &http.Response{
				StatusCode: http.StatusOK,
				Body:       io.NopCloser(strings.NewReader(`[{"Status":"Error","Message":"No records found","PostOffice":null}]`)),
			}, nil
		case "/pincode/452020":
			return nil, errors.New("network unavailable")
		default:
			t.Fatalf("unexpected postal lookup for %s", request.URL.Path)
			return nil, nil
		}
	})
	router := gin.New()
	handler.RegisterRoutes(router)

	for _, test := range []struct {
		pincode string
		status  int
		body    string
	}{
		{"52020", http.StatusBadRequest, "Please enter a valid 6-digit Indian pincode."},
		{"052020", http.StatusBadRequest, "Please enter a valid 6-digit Indian pincode."},
		{"999999", http.StatusNotFound, "Delivery is unavailable for this pincode"},
		{"452020", http.StatusBadGateway, "Unable to verify pincode right now. Please try again."},
	} {
		t.Run(test.pincode, func(t *testing.T) {
			response := httptest.NewRecorder()
			router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/api/delivery-zones/"+test.pincode, nil))
			if response.Code != test.status || !strings.Contains(response.Body.String(), test.body) {
				t.Fatalf("response = %d %s, want %d with %q", response.Code, response.Body, test.status, test.body)
			}
		})
	}
}

func TestDeliveryZoneEstimates(t *testing.T) {
	for _, test := range []struct {
		pincode, district, state, label, message string
		express                                  bool
		minDays, maxDays                         int
	}{
		{"452001", "Indore", "Madhya Pradesh", "1–2 days", "Express Delivery in 1–2 days (COD Available)", true, 1, 2},
		{"800001", "Patna", "Bihar", "1–2 days", "Express Delivery in 1–2 days (COD Available)", true, 1, 2},
		{"110001", "Central Delhi", "Delhi", "3–5 business days", "Standard Delivery in 3–5 business days (COD & Online Payment Available)", false, 3, 5},
		{"560045", "Bangalore", "Karnataka", "3–5 business days", "Standard Delivery in 3–5 business days (COD & Online Payment Available)", false, 3, 5},
		{"462001", "Bhopal", "Madhya Pradesh", "3–5 business days", "Standard Delivery in 3–5 business days (COD & Online Payment Available)", false, 3, 5},
	} {
		t.Run(test.pincode, func(t *testing.T) {
			handler := NewDeliveryHandlers(nil)
			handler.postalClient.Transport = postalTestTransport(func(request *http.Request) (*http.Response, error) {
				if request.URL.Path != "/pincode/"+test.pincode {
					t.Fatalf("unexpected postal lookup: %s", request.URL)
				}
				body := `[{"Status":"Success","PostOffice":[{"District":"` + test.district + `","State":"` + test.state + `"}]}]`
				return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(body))}, nil
			})
			router := gin.New()
			handler.RegisterRoutes(router)
			response := httptest.NewRecorder()
			router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/api/delivery-zones/"+test.pincode, nil))
			if response.Code != http.StatusOK {
				t.Fatalf("response = %d %s", response.Code, response.Body)
			}
			var zone struct {
				Pincode  string `json:"pincode"`
				District string `json:"district"`
				State    string `json:"state"`
				Label    string `json:"delivery_label"`
				Message  string `json:"delivery_message"`
				Express  bool   `json:"express_available"`
				COD      bool   `json:"cod_available"`
				MinDays  int    `json:"minimum_delivery_days"`
				MaxDays  int    `json:"maximum_delivery_days"`
			}
			if err := json.Unmarshal(response.Body.Bytes(), &zone); err != nil {
				t.Fatal(err)
			}
			if zone.Pincode != test.pincode || zone.District != test.district || zone.State != test.state ||
				zone.Label != test.label || zone.Message != test.message || zone.Express != test.express ||
				!zone.COD || zone.MinDays != test.minDays || zone.MaxDays != test.maxDays {
				t.Fatalf("unexpected delivery zone: %+v", zone)
			}
		})
	}
}
