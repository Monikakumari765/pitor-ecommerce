package handlers

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"math/big"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
)

type firebaseTestTransport func(*http.Request) (*http.Response, error)

func (transport firebaseTestTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	return transport(req)
}

func firebaseTestSigner(t *testing.T) *rsa.PrivateKey {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	return key
}

func firebaseTestKeyResponse(key *rsa.PrivateKey) *http.Response {
	encode := base64.RawURLEncoding.EncodeToString
	body, _ := json.Marshal(map[string]any{
		"keys": []map[string]string{{
			"kid": "test-key", "kty": "RSA", "alg": "RS256", "use": "sig",
			"n": encode(key.N.Bytes()), "e": encode(big.NewInt(int64(key.E)).Bytes()),
		}},
	})
	return &http.Response{
		StatusCode: http.StatusOK,
		Header: http.Header{
			"Cache-Control": {"public, max-age=3600"},
			"Age":           {"30"},
		},
		Body: io.NopCloser(strings.NewReader(string(body))),
	}
}

func firebaseTestClaims() firebaseClaims {
	now := time.Now()
	claims := firebaseClaims{
		RegisteredClaims: jwt.RegisteredClaims{
			Issuer:    "https://securetoken.google.com/pitor-ecommerce",
			Audience:  jwt.ClaimStrings{"pitor-ecommerce"},
			Subject:   "firebase-user",
			ExpiresAt: jwt.NewNumericDate(now.Add(time.Hour)),
			IssuedAt:  jwt.NewNumericDate(now.Add(-time.Minute)),
		},
		AuthTime:      jwt.NewNumericDate(now.Add(-time.Minute)),
		Email:         "buyer@example.test",
		EmailVerified: true,
		Name:          "Test Buyer",
		Picture:       "https://example.test/avatar",
	}
	claims.Firebase.SignInProvider = "google.com"
	return claims
}

func signedFirebaseTestToken(t *testing.T, key *rsa.PrivateKey, kid string, claims firebaseClaims) string {
	t.Helper()
	token := jwt.NewWithClaims(jwt.SigningMethodRS256, claims)
	if kid != "" {
		token.Header["kid"] = kid
	}
	signed, err := token.SignedString(key)
	if err != nil {
		t.Fatal(err)
	}
	return signed
}

func TestFirebaseTokenVerification(t *testing.T) {
	key := firebaseTestSigner(t)
	otherKey := firebaseTestSigner(t)
	requests := 0
	verifier := newFirebaseTokenVerifier()
	verifier.client.Transport = firebaseTestTransport(func(req *http.Request) (*http.Response, error) {
		requests++
		if req.Method != http.MethodGet || req.URL.String() != firebasePublicKeysURL {
			t.Fatalf("unexpected request to %s", req.URL)
		}
		return firebaseTestKeyResponse(key), nil
	})

	valid := firebaseTestClaims()
	profile, err := verifier.verify(context.Background(), signedFirebaseTestToken(t, key, "test-key", valid), defaultFirebaseProject)
	if err != nil || profile.Subject != valid.Subject || profile.Email != valid.Email || profile.Name != valid.Name || profile.Picture != valid.Picture {
		t.Fatalf("valid Firebase claims were not returned: %v", err)
	}

	tests := []struct {
		name   string
		key    *rsa.PrivateKey
		kid    string
		mutate func(*firebaseClaims)
	}{
		{name: "bad signature", key: otherKey, kid: "test-key"},
		{name: "unknown key", key: key, kid: "another-key"},
		{name: "missing key ID", key: key},
		{name: "wrong issuer", key: key, kid: "test-key", mutate: func(c *firebaseClaims) { c.Issuer = "https://securetoken.google.com/other" }},
		{name: "wrong audience", key: key, kid: "test-key", mutate: func(c *firebaseClaims) { c.Audience = jwt.ClaimStrings{"other"} }},
		{name: "multiple audiences", key: key, kid: "test-key", mutate: func(c *firebaseClaims) { c.Audience = append(c.Audience, "other") }},
		{name: "empty UID", key: key, kid: "test-key", mutate: func(c *firebaseClaims) { c.Subject = "" }},
		{name: "expired", key: key, kid: "test-key", mutate: func(c *firebaseClaims) { c.ExpiresAt = jwt.NewNumericDate(time.Now().Add(-time.Minute)) }},
		{name: "missing expiry", key: key, kid: "test-key", mutate: func(c *firebaseClaims) { c.ExpiresAt = nil }},
		{name: "missing issue time", key: key, kid: "test-key", mutate: func(c *firebaseClaims) { c.IssuedAt = nil }},
		{name: "future authentication", key: key, kid: "test-key", mutate: func(c *firebaseClaims) { c.AuthTime = jwt.NewNumericDate(time.Now().Add(time.Hour)) }},
		{name: "missing authentication time", key: key, kid: "test-key", mutate: func(c *firebaseClaims) { c.AuthTime = nil }},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			claims := firebaseTestClaims()
			if tt.mutate != nil {
				tt.mutate(&claims)
			}
			raw := signedFirebaseTestToken(t, tt.key, tt.kid, claims)
			if _, err := verifier.verify(context.Background(), raw, defaultFirebaseProject); err == nil {
				t.Fatal("accepted an invalid token")
			}
		})
	}

	hmacToken, err := jwt.NewWithClaims(jwt.SigningMethodHS256, valid).SignedString([]byte("test-secret"))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := verifier.verify(context.Background(), hmacToken, defaultFirebaseProject); err == nil {
		t.Fatal("accepted a non-RS256 token")
	}
	if requests != 1 {
		t.Fatalf("expected one Google key fetch, got %d", requests)
	}

	verifier.expiresAt = time.Now().Add(-time.Second)
	verifier.client.Transport = firebaseTestTransport(func(*http.Request) (*http.Response, error) {
		return nil, errors.New("network unavailable")
	})
	if _, err := verifier.verify(context.Background(), signedFirebaseTestToken(t, key, "test-key", valid), defaultFirebaseProject); !errors.Is(err, errFirebaseKeysUnavailable) {
		t.Fatalf("expected retryable Google key failure, got %v", err)
	}
}

func TestFirebaseLoginRejectsUnverifiedOrNonGoogleEmail(t *testing.T) {
	t.Setenv("FIREBASE_PROJECT_ID", "")
	t.Setenv("FIREBASE_API_KEY", "")
	key := firebaseTestSigner(t)
	handlers := NewAuthHandlers(nil)
	handlers.firebaseTokens.client.Transport = firebaseTestTransport(func(*http.Request) (*http.Response, error) {
		return firebaseTestKeyResponse(key), nil
	})
	router := gin.New()
	handlers.RegisterRoutes(router)

	for _, provider := range []string{"password", "google.com"} {
		t.Run(provider, func(t *testing.T) {
			claims := firebaseTestClaims()
			claims.Firebase.SignInProvider = provider
			claims.EmailVerified = provider != "google.com"
			raw := signedFirebaseTestToken(t, key, "test-key", claims)
			request := httptest.NewRequest(http.MethodPost, "/api/auth/firebase", strings.NewReader(`{"idToken":"`+raw+`"}`))
			request.Header.Set("Content-Type", "application/json")
			response := httptest.NewRecorder()
			router.ServeHTTP(response, request)
			if response.Code != http.StatusUnauthorized || !strings.Contains(response.Body.String(), "verified Google email") {
				t.Fatalf("expected a verified-email error, got %d: %s", response.Code, response.Body.String())
			}
		})
	}
}
