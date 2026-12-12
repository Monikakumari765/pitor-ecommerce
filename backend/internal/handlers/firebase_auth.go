package handlers

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

var firebaseHTTPClient = &http.Client{Timeout: 8 * time.Second}

func (h *AuthHandlers) FirebaseLogin(c *gin.Context) {
	apiKey := os.Getenv("FIREBASE_API_KEY")
	projectID := os.Getenv("FIREBASE_PROJECT_ID")
	if apiKey == "" || projectID == "" {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Google sign-in is not configured on the server."})
		return
	}
	c.Header("Cache-Control", "no-store")
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 16384)
	var input struct {
		IDToken string `json:"idToken" binding:"required"`
	}
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "A Firebase ID token is required."})
		return
	}
	// These claims screen for the configured project. Google verifies the token below.
	var claims jwt.RegisteredClaims
	if _, _, err := jwt.NewParser().ParseUnverified(input.IDToken, &claims); err != nil ||
		claims.Issuer != "https://securetoken.google.com/"+projectID ||
		len(claims.Audience) != 1 || claims.Audience[0] != projectID ||
		claims.Subject == "" || claims.ExpiresAt == nil || !claims.ExpiresAt.After(time.Now()) {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "The Google session is invalid or expired."})
		return
	}
	payload, _ := json.Marshal(input)
	endpoint := "https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + url.QueryEscape(apiKey)
	req, err := http.NewRequestWithContext(c.Request.Context(), http.MethodPost, endpoint, bytes.NewReader(payload))
	if err != nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Could not contact Google sign-in."})
		return
	}
	req.Header.Set("Content-Type", "application/json")
	response, err := firebaseHTTPClient.Do(req)
	if err != nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Could not contact Google sign-in. Try again."})
		return
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		status := http.StatusServiceUnavailable
		message := "Google sign-in is temporarily unavailable."
		if response.StatusCode == http.StatusBadRequest || response.StatusCode == http.StatusUnauthorized {
			status, message = http.StatusUnauthorized, "The Google session could not be verified."
		}
		c.JSON(status, gin.H{"error": message})
		return
	}
	var account struct {
		Users []struct {
			UID      string `json:"localId"`
			Name     string `json:"displayName"`
			Email    string `json:"email"`
			Verified bool   `json:"emailVerified"`
			Disabled bool   `json:"disabled"`
		} `json:"users"`
	}
	if err := json.NewDecoder(io.LimitReader(response.Body, 1<<20)).Decode(&account); err != nil {
		c.JSON(http.StatusBadGateway, gin.H{"error": "Could not read the Google sign-in response."})
		return
	}
	if len(account.Users) != 1 || account.Users[0].UID != claims.Subject ||
		!account.Users[0].Verified || account.Users[0].Disabled || account.Users[0].Email == "" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "A verified Google email is required."})
		return
	}
	profile := account.Users[0]
	email := strings.ToLower(strings.TrimSpace(profile.Email))
	name := strings.TrimSpace(profile.Name)
	if name == "" {
		name = strings.SplitN(email, "@", 2)[0]
	}
	if chars := []rune(name); len(chars) > 200 {
		name = string(chars[:200])
	}

	var user AuthUser
	err = h.pool.QueryRow(c.Request.Context(), `INSERT INTO users (name, email, password_hash, role, firebase_subject)
		VALUES ($1, $2, '', 'CUSTOMER', $3)
		ON CONFLICT (firebase_subject) DO UPDATE SET name = EXCLUDED.name
		RETURNING id, name, email, role`, name, email, projectID+":"+profile.UID,
	).Scan(&user.ID, &user.Name, &user.Email, &user.Role)
	if err != nil {
		var pgError *pgconn.PgError
		if errors.As(err, &pgError) && pgError.Code == "23505" {
			c.JSON(http.StatusConflict, gin.H{"error": "This email already has a Pitor account. Sign in with your Pitor password."})
			return
		}
		c.Error(err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Could not create your Pitor session."})
		return
	}
	token, err := signAuthToken(user)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Authentication is not configured."})
		return
	}
	c.JSON(http.StatusOK, gin.H{"token": token, "user": user})
}
