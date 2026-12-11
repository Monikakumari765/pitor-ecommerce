package services

import "testing"

func TestEventBrokerPublishesToSubscribers(t *testing.T) {
	broker := NewEventBroker()
	client := broker.Subscribe()
	broker.Publish(`{"type":"NEW_ORDER","order_id":42}`)

	select {
	case event := <-client:
		if event != `{"type":"NEW_ORDER","order_id":42}` {
			t.Fatalf("received event %q", event)
		}
	default:
		t.Fatal("subscriber did not receive published event")
	}

	broker.Unsubscribe(client)
	broker.Publish(`{"type":"ORDER_UPDATED","order_id":42}`)
}

func TestEventBrokerStreamTicketsAreSingleUse(t *testing.T) {
	broker := NewEventBroker()
	ticket, err := broker.CreateStreamTicket()
	if err != nil {
		t.Fatalf("CreateStreamTicket() error = %v", err)
	}
	if !broker.ConsumeStreamTicket(ticket) {
		t.Fatal("ConsumeStreamTicket() rejected a newly-created ticket")
	}
	if broker.ConsumeStreamTicket(ticket) {
		t.Fatal("ConsumeStreamTicket() accepted a ticket more than once")
	}
}
