package services

import "testing"

func TestIsAllowedTransition(t *testing.T) {
	tests := []struct {
		current string
		next    string
		allowed bool
	}{
		{current: "PENDING", next: "PAID", allowed: true},
		{current: "PAID", next: "PACKED", allowed: true},
		{current: "PACKED", next: "SHIPPED", allowed: true},
		{current: "SHIPPED", next: "DELIVERED", allowed: true},
		{current: "PENDING", next: "CANCELLED", allowed: true},
		{current: "DELIVERED", next: "CANCELLED", allowed: false},
		{current: "PENDING", next: "SHIPPED", allowed: false},
		{current: "CANCELLED", next: "PAID", allowed: false},
	}

	for _, test := range tests {
		t.Run(test.current+"_"+test.next, func(t *testing.T) {
			if allowed := isAllowedTransition(test.current, test.next); allowed != test.allowed {
				t.Fatalf("isAllowedTransition(%q, %q) = %t, want %t",
					test.current, test.next, allowed, test.allowed)
			}
		})
	}
}

func TestIsCustomerCancellable(t *testing.T) {
	tests := []struct {
		status string
		want   bool
	}{
		{status: "PENDING", want: true},
		{status: "PAID", want: true},
		{status: "PACKED", want: false},
		{status: "SHIPPED", want: false},
		{status: "DELIVERED", want: false},
		{status: "CANCELLED", want: false},
	}

	for _, test := range tests {
		t.Run(test.status, func(t *testing.T) {
			if got := isCustomerCancellable(test.status); got != test.want {
				t.Fatalf("isCustomerCancellable(%q) = %t, want %t",
					test.status, got, test.want)
			}
		})
	}
}
