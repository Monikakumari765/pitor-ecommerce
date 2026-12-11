package services

import (
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"log"
	"sync"
	"time"
)

type EventBroker struct {
	mu      sync.RWMutex
	clients map[chan string]bool
	tickets map[string]time.Time
}

type Event struct {
	Type           string    `json:"type"`
	OrderID        int       `json:"order_id,omitempty"`
	Status         string    `json:"status,omitempty"`
	ProductID      int       `json:"product_id,omitempty"`
	AvailableStock int       `json:"available_stock,omitempty"`
	CreatedAt      time.Time `json:"created_at"`
}

func NewEventBroker() *EventBroker {
	return &EventBroker{
		clients: make(map[chan string]bool),
		tickets: make(map[string]time.Time),
	}
}

func (broker *EventBroker) Subscribe() chan string {
	client := make(chan string, 16)
	broker.mu.Lock()
	if broker.clients == nil {
		broker.clients = make(map[chan string]bool)
	}
	broker.clients[client] = true
	broker.mu.Unlock()
	return client
}

func (broker *EventBroker) CreateStreamTicket() (string, error) {
	randomBytes := make([]byte, 32)
	if _, err := rand.Read(randomBytes); err != nil {
		return "", err
	}
	ticket := base64.RawURLEncoding.EncodeToString(randomBytes)
	now := time.Now()

	broker.mu.Lock()
	if broker.tickets == nil {
		broker.tickets = make(map[string]time.Time)
	}
	for existingTicket, expiresAt := range broker.tickets {
		if !expiresAt.After(now) {
			delete(broker.tickets, existingTicket)
		}
	}
	broker.tickets[ticket] = now.Add(time.Minute)
	broker.mu.Unlock()
	return ticket, nil
}

func (broker *EventBroker) ConsumeStreamTicket(ticket string) bool {
	broker.mu.Lock()
	defer broker.mu.Unlock()
	expiresAt, exists := broker.tickets[ticket]
	if exists {
		delete(broker.tickets, ticket)
	}
	return exists && expiresAt.After(time.Now())
}

func (broker *EventBroker) Unsubscribe(client chan string) {
	broker.mu.Lock()
	if broker.clients[client] {
		delete(broker.clients, client)
		close(client)
	}
	broker.mu.Unlock()
}

func (broker *EventBroker) Publish(eventJSON string) {
	broker.mu.RLock()
	defer broker.mu.RUnlock()
	for client := range broker.clients {
		select {
		case client <- eventJSON:
		default:
			log.Printf("dropping SSE event for a slow client")
		}
	}
}

func (broker *EventBroker) PublishEvent(event Event) {
	event.CreatedAt = time.Now().UTC()
	eventJSON, err := json.Marshal(event)
	if err != nil {
		log.Printf("marshal SSE event: %v", err)
		return
	}
	broker.Publish(string(eventJSON))
}
