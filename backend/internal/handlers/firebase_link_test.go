package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
	"pitor/backend/internal/middleware"
)

func TestFirebaseLinkKeepsExistingAccount(t *testing.T) {
	databaseURL := os.Getenv("PITOR_FIREBASE_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("PITOR_FIREBASE_TEST_DATABASE_URL must point to a migrated test database")
	}
	t.Setenv("FIREBASE_PROJECT_ID", defaultFirebaseProject)
	t.Setenv("JWT_SECRET", "firebase-link-integration-test-key")
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()

	suffix := time.Now().UnixNano()
	email := fmt.Sprintf("buyer-%d@example.test", suffix)
	existingEmail := " " + strings.ToUpper(email) + " "
	account := AuthUser{Name: "Original Pitor Name", Email: existingEmail, Role: "CUSTOMER"}
	const passwordHash = "existing-password-hash"
	const photoURL = "https://example.test/existing-photo"
	if err := pool.QueryRow(ctx, `INSERT INTO users (name, email, role, password_hash, photo_url)
		VALUES ($1, $2, $3, $4, $5) RETURNING id`, account.Name, account.Email, account.Role, passwordHash, photoURL).Scan(&account.ID); err != nil {
		t.Fatal(err)
	}
	defer pool.Exec(ctx, "DELETE FROM users WHERE id = $1", account.ID)
	if _, err := pool.Exec(ctx, `INSERT INTO orders (customer_name, customer_email, shipping_address, total_amount, status, idempotency_key)
		VALUES ($1, $2, 'Existing address', 648, 'CONFIRMED', $3)`, account.Name, account.Email, fmt.Sprintf("existing-order-%d", suffix)); err != nil {
		t.Fatal(err)
	}
	defer pool.Exec(ctx, "DELETE FROM orders WHERE customer_email = $1", account.Email)

	gin.SetMode(gin.TestMode)
	router := gin.New()
	handler := NewAuthHandlers(pool)
	key := firebaseTestSigner(t)
	handler.firebaseTokens.client.Transport = firebaseTestTransport(func(*http.Request) (*http.Response, error) {
		return firebaseTestKeyResponse(key), nil
	})
	router.Use(middleware.WithFirebaseAuth(handler.AuthenticateFirebaseBearer))
	handler.RegisterRoutes(router)
	NewAPIHandlers(pool).RegisterRoutes(router, nil)

	request := func(method, path, credential, idToken string, status int) *httptest.ResponseRecorder {
		t.Helper()
		body, _ := json.Marshal(map[string]string{"idToken": idToken})
		req := httptest.NewRequest(method, path, bytes.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		if credential != "" {
			req.Header.Set("Authorization", "Bearer "+credential)
		}
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		if rec.Code != status {
			t.Fatalf("%s %s returned %d, want %d: %s", method, path, rec.Code, status, rec.Body)
		}
		return rec
	}

	claims := firebaseTestClaims()
	claims.Email = email
	claims.Subject = fmt.Sprintf("firebase-link-%d", suffix)
	googleToken := signedFirebaseTestToken(t, key, "test-key", claims)
	rec := request(http.MethodPost, "/api/auth/firebase", "", googleToken, http.StatusForbidden)
	if !strings.Contains(rec.Body.String(), "GOOGLE_LINK_REQUIRED") {
		t.Fatalf("missing link-required error: %s", rec.Body)
	}
	request(http.MethodPost, "/api/auth/firebase/link", "", googleToken, http.StatusUnauthorized)
	request(http.MethodPost, "/api/auth/firebase", googleToken, googleToken, http.StatusUnauthorized)

	pitorToken, err := signAuthToken(account)
	if err != nil {
		t.Fatal(err)
	}
	link := request(http.MethodPost, "/api/auth/firebase", pitorToken, googleToken, http.StatusOK)
	var session struct {
		Token string   `json:"token"`
		User  AuthUser `json:"user"`
	}
	if err := json.Unmarshal(link.Body.Bytes(), &session); err != nil || session.Token == "" ||
		session.User.ID != account.ID || session.User.Name != account.Name ||
		session.User.UID != claims.Subject || session.User.PhotoURL != photoURL {
		t.Fatalf("link changed the account or omitted its session: %+v (%v)", session, err)
	}
	request(http.MethodGet, "/api/orders?scope=mine", session.Token, "", http.StatusOK)
	request(http.MethodPost, "/api/auth/firebase", "", googleToken, http.StatusOK)
	request(http.MethodPost, "/api/auth/firebase/link", pitorToken, googleToken, http.StatusOK)
	claims.Subject += "-other"
	otherGoogleToken := signedFirebaseTestToken(t, key, "test-key", claims)
	request(http.MethodPost, "/api/auth/firebase", pitorToken, otherGoogleToken, http.StatusConflict)

	var storedHash string
	if err := pool.QueryRow(ctx, "SELECT password_hash FROM users WHERE id = $1", account.ID).Scan(&storedHash); err != nil || storedHash != passwordHash {
		t.Fatalf("link changed the password credential: %v", err)
	}
	var orderCount int
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM orders WHERE customer_email = $1", account.Email).Scan(&orderCount); err != nil || orderCount != 1 {
		t.Fatalf("link changed existing orders: count %d, err %v", orderCount, err)
	}
}
