package handlers

import (
	"encoding/json"
	"testing"
)

func TestNormalizeAddress(t *testing.T) {
	tests := []struct {
		name    string
		input   string
		want    string
		wantErr bool
	}{
		{name: "object", input: ` {"city":"Portland","postal_code":"97201"} `, want: `{"city":"Portland","postal_code":"97201"}`},
		{name: "string", input: `"10 Market Street"`, want: "10 Market Street"},
		{name: "empty string", input: `""`, wantErr: true},
		{name: "array rejected", input: `["address"]`, wantErr: true},
		{name: "null rejected", input: `null`, wantErr: true},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			got, err := normalizeAddress(json.RawMessage(test.input))
			if (err != nil) != test.wantErr {
				t.Fatalf("normalizeAddress() error = %v, wantErr %t", err, test.wantErr)
			}
			if err == nil && got != test.want {
				t.Fatalf("normalizeAddress() = %q, want %q", got, test.want)
			}
		})
	}
}
