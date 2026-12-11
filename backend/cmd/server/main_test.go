package main

import (
	"testing"
)

func TestAllowedOriginsIncludesViteHostsByDefault(t *testing.T) {
	t.Setenv("ALLOWED_ORIGINS", "")

	origins := allowedOrigins()
	allowed := make(map[string]bool, len(origins))
	for _, origin := range origins {
		allowed[origin] = true
	}

	for _, origin := range []string{
		"http://localhost:5173",
		"http://127.0.0.1:5173",
	} {
		if !allowed[origin] {
			t.Errorf("allowedOrigins() does not include %q", origin)
		}
	}
}
