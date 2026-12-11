package handlers

import (
	"fmt"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"pitor/backend/internal/middleware"
	"pitor/backend/internal/services"
)

type SSEHandler struct {
	broker *services.EventBroker
}

func NewSSEHandler(broker *services.EventBroker) *SSEHandler {
	return &SSEHandler{broker: broker}
}

func (handler *SSEHandler) RegisterRoutes(router gin.IRouter) {
	router.POST(
		"/api/admin/stream-ticket",
		middleware.AuthRequired(),
		middleware.AdminOnly(),
		handler.CreateStreamTicket,
	)
	router.GET("/api/admin/stream", handler.Stream)
}

func (handler *SSEHandler) CreateStreamTicket(c *gin.Context) {
	ticket, err := handler.broker.CreateStreamTicket()
	if err != nil {
		c.Error(fmt.Errorf("create admin stream ticket: %w", err))
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not start live admin feed"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"ticket": ticket})
}

func (handler *SSEHandler) Stream(c *gin.Context) {
	if !handler.broker.ConsumeStreamTicket(c.Query("ticket")) {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "a valid admin stream ticket is required"})
		return
	}

	client := handler.broker.Subscribe()
	defer handler.broker.Unsubscribe(client)

	c.Header("Content-Type", "text/event-stream")
	c.Header("Cache-Control", "no-cache")
	c.Header("Connection", "keep-alive")
	c.Header("X-Accel-Buffering", "no")
	c.Status(http.StatusOK)
	if _, err := fmt.Fprint(c.Writer, ": connected\n\n"); err != nil {
		return
	}
	c.Writer.Flush()
	keepAlive := time.NewTicker(20 * time.Second)
	defer keepAlive.Stop()

	for {
		select {
		case <-c.Request.Context().Done():
			return
		case <-keepAlive.C:
			if _, err := fmt.Fprint(c.Writer, ": keep-alive\n\n"); err != nil {
				return
			}
			c.Writer.Flush()
		case event, open := <-client:
			if !open {
				return
			}
			if _, err := fmt.Fprintf(c.Writer, "data: %s\n\n", event); err != nil {
				return
			}
			c.Writer.Flush()
		}
	}
}
