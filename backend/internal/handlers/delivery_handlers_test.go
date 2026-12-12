package handlers

import (
	"context"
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
			name:     "explicit error",
			body:     `[{"Status":"Error","PostOffice":null}]`,
			status:   http.StatusOK,
			notFound: true,
		},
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
				Body:       io.NopCloser(strings.NewReader(`[{"Status":"Error","PostOffice":null}]`)),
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
		{"052020", http.StatusBadRequest, "Please enter a valid 6-digit Indian pincode."},
		{"999999", http.StatusNotFound, "Delivery is unavailable for this pincode."},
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
