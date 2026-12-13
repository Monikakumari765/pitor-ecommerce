package handlers

import (
	"errors"
	"net/http"
	"net/mail"
	"os"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgconn"
)

func (h *AuthHandlers) FirebaseLogin(c *gin.Context) {
	projectID := strings.TrimSpace(os.Getenv("FIREBASE_PROJECT_ID"))
	if projectID == "" {
		projectID = defaultFirebaseProject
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
	profile, err := h.firebaseTokens.verify(c.Request.Context(), input.IDToken, projectID)
	if err != nil {
		if errors.Is(err, errFirebaseKeysUnavailable) {
			_ = c.Error(err)
			c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Google sign-in is temporarily unavailable. Try reconnecting."})
		} else {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "The Google session is invalid or expired."})
		}
		return
	}

	email := strings.ToLower(strings.TrimSpace(profile.Email))
	address, err := mail.ParseAddress(email)
	if profile.Firebase.SignInProvider != "google.com" || !profile.EmailVerified || err != nil ||
		address.Address != email || len(email) > 320 {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "A verified Google email is required."})
		return
	}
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
		RETURNING id, name, email, role`, name, email, projectID+":"+profile.Subject,
	).Scan(&user.ID, &user.Name, &user.Email, &user.Role)
	if err != nil {
		var pgError *pgconn.PgError
		if errors.As(err, &pgError) && pgError.Code == "23505" {
			c.JSON(http.StatusConflict, gin.H{"error": "This email already has a Pitor account. Sign in with your Pitor password."})
			return
		}
		_ = c.Error(err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Could not create your Pitor session."})
		return
	}
	user.UID = profile.Subject
	user.PhotoURL = profile.Picture
	token, err := signAuthToken(user)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Authentication is not configured."})
		return
	}
	c.JSON(http.StatusOK, gin.H{"token": token, "user": user})
}
