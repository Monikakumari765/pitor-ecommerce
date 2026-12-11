package services

import (
	"context"
	"errors"
	"testing"
)

func TestProcessPaymentEventRejectsInvalidEventsBeforeDatabaseAccess(t *testing.T) {
	service := NewPaymentWebhookService(nil)
	tests := []PaymentWebhookEvent{
		{EventID: "evt_1", OrderID: 1, EventType: "payment.unknown"},
		{EventID: "evt_1", OrderID: 0, EventType: PaymentSucceeded},
		{EventID: "", OrderID: 1, EventType: PaymentFailed},
	}

	for _, event := range tests {
		_, err := service.ProcessPaymentEvent(context.Background(), event)
		if !errors.Is(err, ErrInvalidPaymentEvent) {
			t.Errorf("ProcessPaymentEvent(%+v) error = %v, want ErrInvalidPaymentEvent", event, err)
		}
	}
}
