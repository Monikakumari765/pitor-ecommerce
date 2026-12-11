package handlers

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"pitor/backend/internal/services"
)

func TestSSEStreamRejectsMissingTicket(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	NewSSEHandler(services.NewEventBroker()).RegisterRoutes(router)

	request := httptest.NewRequest(http.MethodGet, "/api/admin/stream", nil)
	response := httptest.NewRecorder()
	router.ServeHTTP(response, request)

	if response.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want %d", response.Code, http.StatusUnauthorized)
	}
}
