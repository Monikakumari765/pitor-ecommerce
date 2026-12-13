package handlers

import (
	"context"
	"errors"
	"net/http"
	"net/mail"
	"os"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

var (
	errGoogleLinkRequired  = errors.New("Google link requires an existing Pitor session")
	errGoogleLinkMismatch  = errors.New("Google account does not match the existing Pitor account")
	errGoogleAlreadyLinked = errors.New("a different Google account is already linked")
)

const firebaseAccountColumns = "id, name, email, role, COALESCE(photo_url, '')"

func (h *AuthHandlers) FirebaseLogin(c *gin.Context) {
	h.finishFirebaseLogin(c, c.GetInt("userID"))
}

func (h *AuthHandlers) LinkFirebaseAccount(c *gin.Context) {
	accountID := c.GetInt("userID")
	if accountID <= 0 || c.GetString("firebaseUID") != "" {
		c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "Connect Google from your existing Pitor session."})
		return
	}
	h.finishFirebaseLogin(c, accountID)
}

func (h *AuthHandlers) finishFirebaseLogin(c *gin.Context, linkAccountID int) {
	c.Header("Cache-Control", "no-store")
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 16384)
	var input struct {
		IDToken string `json:"idToken" binding:"required"`
	}
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "A Firebase ID token is required."})
		return
	}
	user, ok := h.firebaseAccount(c, input.IDToken, linkAccountID)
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
	user, ok := h.firebaseAccount(c, token, 0)
	return user.ID, user.UID, user.Role, ok
}

func (h *AuthHandlers) firebaseAccount(c *gin.Context, token string, linkAccountID int) (AuthUser, bool) {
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

	subject := projectID + ":" + profile.Subject
	user, err := h.resolveFirebaseAccount(c.Request.Context(), subject, email, name, strings.TrimSpace(profile.Picture), linkAccountID)
	if err != nil {
		switch {
		case errors.Is(err, errGoogleLinkRequired):
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{
				"code": "GOOGLE_LINK_REQUIRED", "error": "Confirm your Pitor account to complete Google sign-in.",
			})
		case errors.Is(err, errGoogleLinkMismatch):
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "Choose the Google account with the same email as your Pitor account."})
		case errors.Is(err, errGoogleAlreadyLinked):
			c.AbortWithStatusJSON(http.StatusConflict, gin.H{"error": "This Pitor account is already connected to a different Google account."})
		default:
			_ = c.Error(err)
			c.AbortWithStatusJSON(http.StatusInternalServerError, gin.H{"error": "Could not create your Pitor session."})
		}
		return AuthUser{}, false
	}
	user.UID = profile.Subject
	return user, true
}

func (h *AuthHandlers) resolveFirebaseAccount(ctx context.Context, subject, email, name, photoURL string, linkAccountID int) (AuthUser, error) {
	// A concurrent sign-in or registration can win a unique key. Read the resulting account on retry.
	for attempt := 0; ; attempt++ {
		user, err := h.findOrLinkFirebaseAccount(ctx, subject, email, name, photoURL, linkAccountID)
		var pgError *pgconn.PgError
		if attempt > 0 || !errors.As(err, &pgError) || pgError.Code != "23505" {
			return user, err
		}
	}
}

func (h *AuthHandlers) findOrLinkFirebaseAccount(ctx context.Context, subject, email, name, photoURL string, linkAccountID int) (AuthUser, error) {
	var user AuthUser
	err := h.pool.QueryRow(ctx, `SELECT `+firebaseAccountColumns+` FROM users WHERE firebase_subject = $1`, subject).
		Scan(&user.ID, &user.Name, &user.Email, &user.Role, &user.PhotoURL)
	if err == nil {
		if linkAccountID != 0 && user.ID != linkAccountID {
			return AuthUser{}, errGoogleLinkMismatch
		}
		if strings.TrimSpace(user.PhotoURL) == "" && photoURL != "" {
			err = h.pool.QueryRow(ctx, `UPDATE users
				SET photo_url = COALESCE(NULLIF(btrim(photo_url), ''), $2)
				WHERE firebase_subject = $1 RETURNING photo_url`, subject, photoURL).Scan(&user.PhotoURL)
		}
		return user, err
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return AuthUser{}, err
	}

	if linkAccountID != 0 {
		// The account ID comes from the Pitor JWT, and the email and subject come from the verified Firebase ID token.
		err = h.pool.QueryRow(ctx, `UPDATE users
			SET firebase_subject = $3, photo_url = COALESCE(NULLIF(btrim(photo_url), ''), NULLIF($4, ''))
			WHERE id = $1 AND lower(btrim(email)) = $2 AND (firebase_subject IS NULL OR firebase_subject = $3)
			RETURNING `+firebaseAccountColumns, linkAccountID, email, subject, photoURL).
			Scan(&user.ID, &user.Name, &user.Email, &user.Role, &user.PhotoURL)
		if errors.Is(err, pgx.ErrNoRows) {
			var alreadyLinked bool
			err := h.pool.QueryRow(ctx, `SELECT firebase_subject IS NOT NULL FROM users WHERE id = $1 AND lower(btrim(email)) = $2`,
				linkAccountID, email).Scan(&alreadyLinked)
			if err == nil && alreadyLinked {
				return AuthUser{}, errGoogleAlreadyLinked
			}
			if err != nil && !errors.Is(err, pgx.ErrNoRows) {
				return AuthUser{}, err
			}
			return AuthUser{}, errGoogleLinkMismatch
		}
		return user, err
	}

	var existingEmail bool
	err = h.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM users WHERE lower(btrim(email)) = $1)`, email).Scan(&existingEmail)
	if err != nil {
		return AuthUser{}, err
	}
	if existingEmail {
		// A concurrent linking request may have attached this very subject since the first query.
		err = h.pool.QueryRow(ctx, `SELECT `+firebaseAccountColumns+` FROM users WHERE firebase_subject = $1`, subject).
			Scan(&user.ID, &user.Name, &user.Email, &user.Role, &user.PhotoURL)
		if errors.Is(err, pgx.ErrNoRows) {
			return AuthUser{}, errGoogleLinkRequired
		}
		return user, err
	}

	err = h.pool.QueryRow(ctx, `INSERT INTO users (name, email, password_hash, role, firebase_subject, photo_url)
		VALUES ($1, $2, '', 'CUSTOMER', $3, NULLIF($4, '')) RETURNING `+firebaseAccountColumns, name, email, subject, photoURL).
		Scan(&user.ID, &user.Name, &user.Email, &user.Role, &user.PhotoURL)
	return user, err
}
