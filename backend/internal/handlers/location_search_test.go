package handlers

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestSearchDeliveryLocations(t *testing.T) {
	handler := NewDeliveryHandlers(nil)
	handler.postalClient.Transport = postalTestTransport(func(request *http.Request) (*http.Response, error) {
		body := `[{"Status":"Success","PostOffice":[{"Name":"Indore G.P.O.","District":"Indore","State":"Madhya Pradesh","PINCode":"452001"},{"Name":"Indore G.P.O.","District":"Indore","State":"Madhya Pradesh","PINCode":"452001"},{"Name":"Invalid","District":"Indore","State":"Madhya Pradesh","PINCode":"000001"}]}]`
		switch request.URL.Path {
		case "/postoffice/Indore G.P.O.":
		case "/pincode/452020":
			body = `[{"Status":"Success","PostOffice":[{"Name":"Palda","District":"Indore","State":"Madhya Pradesh"}]}]`
		case "/postoffice/Nowhere", "/pincode/999999":
			body = `[{"Status":"Error","Message":"No records found","PostOffice":null}]`
		default:
			t.Fatalf("unexpected postal lookup: %s", request.URL)
		}
		return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(body))}, nil
	})
	router := gin.New()
	handler.RegisterRoutes(router)

	for _, test := range []struct {
		query   string
		status  int
		pincode string
	}{
		{"452020", http.StatusOK, "452020"},
		{"Indore%20G.P.O.", http.StatusOK, "452001"},
		{"Nowhere", http.StatusOK, ""},
		{"999999", http.StatusNotFound, ""},
		{"052020", http.StatusBadRequest, ""},
		{"52020", http.StatusBadRequest, ""},
	} {
		response := httptest.NewRecorder()
		router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/api/delivery-locations/search?q="+test.query, nil))
		if response.Code != test.status {
			t.Fatalf("%s: status = %d, want %d", test.query, response.Code, test.status)
		}
		if test.status != http.StatusOK {
			continue
		}
		var locations []deliveryLocation
		if err := json.Unmarshal(response.Body.Bytes(), &locations); err != nil {
			t.Fatal(err)
		}
		if test.pincode == "" {
			if len(locations) != 0 {
				t.Fatalf("unexpected locations: %+v", locations)
			}
		} else if len(locations) != 1 || locations[0].Pincode != test.pincode || locations[0].City != "Indore" {
			t.Fatalf("unexpected locations: %+v", locations)
		}
	}
}

func TestReverseDeliveryLocationRoundsAndCaches(t *testing.T) {
	handler := NewDeliveryHandlers(nil)
	requests := 0
	handler.geocoder.client.Transport = postalTestTransport(func(request *http.Request) (*http.Response, error) {
		requests++
		query := request.URL.Query()
		if query.Get("lat") != "22.719" || query.Get("lon") != "75.857" || request.Header.Get("User-Agent") == "" {
			t.Fatalf("unexpected reverse lookup: %s", request.URL)
		}
		body := `{"address":{"suburb":"Palda","city":"Indore","state":"Madhya Pradesh","postcode":"452020","country_code":"in"}}`
		return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(body))}, nil
	})
	router := gin.New()
	handler.RegisterRoutes(router)
	for _, body := range []string{
		`{"latitude":22.71878,"longitude":75.85711}`,
		`{"latitude":22.7189,"longitude":75.8569}`,
	} {
		response := httptest.NewRecorder()
		request := httptest.NewRequest(http.MethodPost, "/api/delivery-locations/reverse", strings.NewReader(body))
		request.Header.Set("Content-Type", "application/json")
		router.ServeHTTP(response, request)
		if response.Code != http.StatusOK || response.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("unexpected response: %d %s", response.Code, response.Body)
		}
		var location deliveryLocation
		if err := json.Unmarshal(response.Body.Bytes(), &location); err != nil {
			t.Fatal(err)
		}
		if location != (deliveryLocation{"Palda", "Indore", "Madhya Pradesh", "452020"}) {
			t.Fatalf("unexpected location: %+v", location)
		}
	}
	if requests != 1 {
		t.Fatalf("sent %d geocoder requests, want 1", requests)
	}
}
