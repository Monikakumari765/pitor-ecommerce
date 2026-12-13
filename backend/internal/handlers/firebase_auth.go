package handlers

import (
	"errors"
	"net/http"
	"net/mail"
	"os"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

func (h *AuthHandlers) FirebaseLogin(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 16384)
	var input struct {
		IDToken string `json:"idToken" binding:"required"`
	}
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "A Firebase ID token is required."})
		return
	}
	user, ok := h.firebaseAccount(c, input.IDToken)
	if !ok {
		return
	}
	token, err := signAuthToken(user)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Authentication is not configured."})
		return
	}
	c.JSON(http.StatusOK, gin.H{"token": token, "user": user})
}

func (h *AuthHandlers) AuthenticateFirebaseBearer(c *gin.Context, token string) (int, string, string, bool) {
	user, ok := h.firebaseAccount(c, token)
	return user.ID, user.UID, user.Role, ok
}

func (h *AuthHandlers) firebaseAccount(c *gin.Context, token string) (AuthUser, bool) {
	projectID := strings.TrimSpace(os.Getenv("FIREBASE_PROJECT_ID"))
	if projectID == "" {
		projectID = defaultFirebaseProject
	}
	profile, err := h.firebaseTokens.verify(c.Request.Context(), token, projectID)
	if err != nil {
		if errors.Is(err, errFirebaseKeysUnavailable) {
			_ = c.Error(err)
			c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Google sign-in is temporarily unavailable. Try reconnecting."})
		} else {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "The Google session is invalid or expired."})
		}
		c.Abort()
		return AuthUser{}, false
	}

	email := strings.ToLower(strings.TrimSpace(profile.Email))
	address, err := mail.ParseAddress(email)
	if profile.Firebase.SignInProvider != "google.com" || !profile.EmailVerified || err != nil ||
		address.Address != email || len(email) > 320 {
		c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "A verified Google email is required."})
		return AuthUser{}, false
	}
	name := strings.TrimSpace(profile.Name)
	if name == "" {
		name = strings.SplitN(email, "@", 2)[0]
	}
	if chars := []rune(name); len(chars) > 200 {
		name = string(chars[:200])
	}

	var user AuthUser
	subject := projectID + ":" + profile.Subject
	err = h.pool.QueryRow(c.Request.Context(),
		`SELECT id, name, email, role FROM users WHERE firebase_subject = $1`, subject,
	).Scan(&user.ID, &user.Name, &user.Email, &user.Role)
	if errors.Is(err, pgx.ErrNoRows) {
		err = h.pool.QueryRow(c.Request.Context(), `INSERT INTO users (name, email, password_hash, role, firebase_subject)
			VALUES ($1, $2, '', 'CUSTOMER', $3)
			ON CONFLICT (firebase_subject) DO UPDATE SET name = EXCLUDED.name
			RETURNING id, name, email, role`, name, email, subject,
		).Scan(&user.ID, &user.Name, &user.Email, &user.Role)
	}
	if err != nil {
		var pgError *pgconn.PgError
		if errors.As(err, &pgError) && pgError.Code == "23505" {
			c.AbortWithStatusJSON(http.StatusConflict, gin.H{"error": "This email already has a Pitor account. Sign in with your Pitor password."})
			return AuthUser{}, false
		}
		_ = c.Error(err)
		c.AbortWithStatusJSON(http.StatusInternalServerError, gin.H{"error": "Could not create your Pitor session."})
		return AuthUser{}, false
	}
	user.UID = profile.Subject
	user.PhotoURL = profile.Picture
	return user, true
}
