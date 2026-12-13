package handlers

import (
	"context"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"math/big"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

const firebasePublicKeysURL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"
const defaultFirebaseProject = "pitor-ecommerce"

var errFirebaseKeysUnavailable = errors.New("Firebase signing keys unavailable")

type firebaseClaims struct {
	jwt.RegisteredClaims
	AuthTime      *jwt.NumericDate `json:"auth_time"`
	Email         string           `json:"email"`
	EmailVerified bool             `json:"email_verified"`
	Name          string           `json:"name"`
	Picture       string           `json:"picture"`
	Firebase      struct {
		SignInProvider string `json:"sign_in_provider"`
	} `json:"firebase"`
}

type firebaseTokenVerifier struct {
	client *http.Client

	mu        sync.Mutex
	keys      map[string]*rsa.PublicKey
	expiresAt time.Time
}

func newFirebaseTokenVerifier() *firebaseTokenVerifier {
	return &firebaseTokenVerifier{client: &http.Client{Timeout: 8 * time.Second}}
}

func (v *firebaseTokenVerifier) verify(ctx context.Context, rawToken, projectID string) (firebaseClaims, error) {
	var claims firebaseClaims
	_, err := jwt.ParseWithClaims(rawToken, &claims, func(token *jwt.Token) (any, error) {
		kid, ok := token.Header["kid"].(string)
		if !ok || kid == "" {
			return nil, jwt.ErrTokenSignatureInvalid
		}
		return v.key(ctx, kid)
	}, jwt.WithValidMethods([]string{jwt.SigningMethodRS256.Alg()}),
		jwt.WithIssuer("https://securetoken.google.com/"+projectID),
		jwt.WithAudience(projectID), jwt.WithExpirationRequired(), jwt.WithIssuedAt())
	if err != nil {
		return firebaseClaims{}, err
	}
	if len(claims.Audience) != 1 || claims.Subject == "" || len(claims.Subject) > 128 ||
		claims.IssuedAt == nil || claims.AuthTime == nil || claims.AuthTime.After(time.Now()) {
		return firebaseClaims{}, jwt.ErrTokenInvalidClaims
	}
	return claims, nil
}

func (v *firebaseTokenVerifier) key(ctx context.Context, kid string) (*rsa.PublicKey, error) {
	v.mu.Lock()
	defer v.mu.Unlock()

	if !time.Now().Before(v.expiresAt) {
		if err := v.refreshKeys(ctx); err != nil {
			return nil, errors.Join(errFirebaseKeysUnavailable, err)
		}
	}
	key := v.keys[kid]
	if key == nil {
		return nil, jwt.ErrTokenSignatureInvalid
	}
	return key, nil
}

func (v *firebaseTokenVerifier) refreshKeys(ctx context.Context) error {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, firebasePublicKeysURL, nil)
	if err != nil {
		return err
	}
	response, err := v.client.Do(request)
	if err != nil {
		return err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return errors.New("unexpected response from Google signing keys: " + response.Status)
	}

	var set struct {
		Keys []struct {
			ID        string `json:"kid"`
			Type      string `json:"kty"`
			Algorithm string `json:"alg"`
			Usage     string `json:"use"`
			Modulus   string `json:"n"`
			Exponent  string `json:"e"`
		} `json:"keys"`
	}
	if err := json.NewDecoder(io.LimitReader(response.Body, 64<<10)).Decode(&set); err != nil {
		return err
	}
	keys := make(map[string]*rsa.PublicKey, len(set.Keys))
	for _, item := range set.Keys {
		if item.ID == "" || item.Type != "RSA" || item.Algorithm != "RS256" || item.Usage != "sig" {
			continue
		}
		n, nErr := base64.RawURLEncoding.DecodeString(item.Modulus)
		e, eErr := base64.RawURLEncoding.DecodeString(item.Exponent)
		if nErr != nil || eErr != nil {
			continue
		}
		modulus := new(big.Int).SetBytes(n)
		exponent := new(big.Int).SetBytes(e)
		if modulus.BitLen() < 2048 || exponent.BitLen() > 31 || exponent.Int64() < 3 || exponent.Bit(0) != 1 {
			continue
		}
		keys[item.ID] = &rsa.PublicKey{N: modulus, E: int(exponent.Int64())}
	}
	if len(keys) == 0 {
		return errors.New("Google returned no usable Firebase signing keys")
	}
	v.keys = keys
	v.expiresAt = time.Now().Add(firebaseKeyLifetime(response.Header))
	return nil
}

func firebaseKeyLifetime(headers http.Header) time.Duration {
	for _, directive := range strings.Split(headers.Get("Cache-Control"), ",") {
		value, ok := strings.CutPrefix(strings.TrimSpace(directive), "max-age=")
		if !ok {
			continue
		}
		seconds, err := strconv.ParseUint(value, 10, 32)
		if err == nil {
			age, _ := strconv.ParseUint(headers.Get("Age"), 10, 32)
			return time.Duration(seconds-min(seconds, age)) * time.Second
		}
	}
	return 5 * time.Minute
}
