package handlers

import (
	"errors"
	"net/http"
	"net/mail"
	"os"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/crypto/bcrypt"
	"pitor/backend/internal/middleware"
)

type AuthHandlers struct {
	pool           *pgxpool.Pool
	firebaseTokens *firebaseTokenVerifier
}

type AuthUser struct {
	ID       int    `json:"id"`
	Name     string `json:"name"`
	Email    string `json:"email"`
	Role     string `json:"role"`
	UID      string `json:"uid,omitempty"`
	PhotoURL string `json:"photoURL,omitempty"`
}

type authRequest struct {
	Name     string `json:"name"`
	Email    string `json:"email"`
	Password string `json:"password"`
}

type authTokenClaims struct {
	UserID int    `json:"user_id"`
	Role   string `json:"role"`
	jwt.RegisteredClaims
}

func NewAuthHandlers(pool *pgxpool.Pool) *AuthHandlers {
	return &AuthHandlers{pool: pool, firebaseTokens: newFirebaseTokenVerifier()}
}

func (handlers *AuthHandlers) RegisterRoutes(router gin.IRouter) {
	api := router.Group("/api/auth")
	api.POST("/register", handlers.Register)
	api.POST("/login", handlers.Login)
	api.POST("/firebase", middleware.OptionalPitorSession(), handlers.FirebaseLogin)
	api.POST("/firebase/link", middleware.AuthRequired(), handlers.LinkFirebaseAccount)
}

func (handlers *AuthHandlers) Register(c *gin.Context) {
	var request authRequest
	if err := c.ShouldBindJSON(&request); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "name, email, and password are required"})
		return
	}
	name := strings.TrimSpace(request.Name)
	email := strings.ToLower(strings.TrimSpace(request.Email))
	address, err := mail.ParseAddress(email)
	if name == "" || len(name) > 200 || err != nil || address.Address != email ||
		request.Password == "" || len(request.Password) > 72 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "provide a valid name, email, and password (up to 72 bytes)"})
		return
	}

	passwordHash, err := bcrypt.GenerateFromPassword([]byte(request.Password), bcrypt.DefaultCost)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not secure password"})
		return
	}

	var user AuthUser
	err = handlers.pool.QueryRow(c.Request.Context(),
		`INSERT INTO users (name, email, password_hash, role)
		 VALUES ($1, $2, $3, 'CUSTOMER')
		 RETURNING id, name, email, role`, name, email, string(passwordHash),
	).Scan(&user.ID, &user.Name, &user.Email, &user.Role)
	if err != nil {
		var pgError *pgconn.PgError
		if errors.As(err, &pgError) && pgError.Code == "23505" {
			c.JSON(http.StatusConflict, gin.H{"error": "an account with that email already exists"})
			return
		}
		c.Error(err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not register account"})
		return
	}

	token, err := signAuthToken(user)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "authentication is not configured"})
		return
	}
	c.JSON(http.StatusCreated, gin.H{"token": token, "user": user})
}

func (handlers *AuthHandlers) Login(c *gin.Context) {
	var request authRequest
	if err := c.ShouldBindJSON(&request); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "email and password are required"})
		return
	}
	email := strings.ToLower(strings.TrimSpace(request.Email))
	var user AuthUser
	var passwordHash string
	err := handlers.pool.QueryRow(c.Request.Context(),
		`SELECT id, name, email, role, password_hash, COALESCE(photo_url, '') FROM users WHERE email = $1`, email,
	).Scan(&user.ID, &user.Name, &user.Email, &user.Role, &passwordHash, &user.PhotoURL)
	if errors.Is(err, pgx.ErrNoRows) || err == nil && bcrypt.CompareHashAndPassword([]byte(passwordHash), []byte(request.Password)) != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid email or password"})
		return
	}
	if err != nil {
		c.Error(err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not authenticate"})
		return
	}
	token, err := signAuthToken(user)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "authentication is not configured"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"token": token, "user": user})
}

func signAuthToken(user AuthUser) (string, error) {
	secret := os.Getenv("JWT_SECRET")
	if secret == "" {
		return "", errors.New("JWT_SECRET is not configured")
	}
	claims := authTokenClaims{
		UserID: user.ID,
		Role:   user.Role,
		RegisteredClaims: jwt.RegisteredClaims{
			Issuer:    "pitor-ecommerce",
			Subject:   "user",
			IssuedAt:  jwt.NewNumericDate(time.Now()),
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(24 * time.Hour)),
		},
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString([]byte(secret))
}
