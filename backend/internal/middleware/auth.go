package middleware

import (
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
)

type authClaims struct {
	UserID int    `json:"user_id"`
	Role   string `json:"role"`
	jwt.RegisteredClaims
}

const firebaseAuthenticatorKey = "firebaseAuthenticator"

type FirebaseAuthenticator func(*gin.Context, string) (userID int, uid, role string, ok bool)

// WithFirebaseAuth supplies a verifier to routes that call AuthRequired.
func WithFirebaseAuth(authenticate FirebaseAuthenticator) gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Set(firebaseAuthenticatorKey, authenticate)
		c.Next()
	}
}

func AuthRequired() gin.HandlerFunc {
	return func(c *gin.Context) {
		rawToken, ok := bearerToken(c)
		if !ok {
			return
		}
		// The unverified algorithm only selects a verifier. Each verifier checks the signature and claims.
		if authenticate, ok := c.Get(firebaseAuthenticatorKey); ok && len(rawToken) <= 16<<10 {
			token, _, err := jwt.NewParser().ParseUnverified(rawToken, &jwt.RegisteredClaims{})
			if err == nil && token.Method == jwt.SigningMethodRS256 {
				userID, uid, role, ok := authenticate.(FirebaseAuthenticator)(c, rawToken)
				if ok {
					c.Set("userID", userID)
					c.Set("firebaseUID", uid)
					c.Set("role", role)
					c.Next()
				}
				return
			}
		}

		authenticatePitor(c, rawToken)
	}
}

// OptionalPitorSession accepts a Pitor JWT as proof of an existing session during Google sign-in.
func OptionalPitorSession() gin.HandlerFunc {
	return func(c *gin.Context) {
		if strings.TrimSpace(c.GetHeader("Authorization")) == "" {
			c.Next()
			return
		}
		if rawToken, ok := bearerToken(c); ok {
			authenticatePitor(c, rawToken)
		}
	}
}

func bearerToken(c *gin.Context) (string, bool) {
	header := strings.TrimSpace(c.GetHeader("Authorization"))
	parts := strings.SplitN(header, " ", 2)
	if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") || strings.TrimSpace(parts[1]) == "" {
		c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "a bearer token is required"})
		return "", false
	}
	return strings.TrimSpace(parts[1]), true
}

func authenticatePitor(c *gin.Context, rawToken string) {
	secret := os.Getenv("JWT_SECRET")
	if secret == "" {
		c.AbortWithStatusJSON(http.StatusInternalServerError, gin.H{"error": "authentication is not configured"})
		return
	}
	claims := &authClaims{}
	token, err := jwt.ParseWithClaims(rawToken, claims, func(token *jwt.Token) (any, error) {
		if _, ok := token.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, jwt.ErrSignatureInvalid
		}
		return []byte(secret), nil
	}, jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}), jwt.WithLeeway(30*time.Second))
	if err != nil || token == nil || !token.Valid || claims.UserID <= 0 || claims.Role == "" {
		c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "invalid or expired bearer token"})
		return
	}

	c.Set("userID", claims.UserID)
	c.Set("role", claims.Role)
	c.Next()
}

func AdminOnly() gin.HandlerFunc {
	return func(c *gin.Context) {
		role, exists := c.Get("role")
		if !exists || role != "ADMIN" {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "admin access required"})
			return
		}
		c.Next()
	}
}
