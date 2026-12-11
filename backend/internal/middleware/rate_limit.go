package middleware

import (
	"net"
	"net/http"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"golang.org/x/time/rate"
)

const rateLimitIdle = 5 * time.Minute

type ipBucket struct {
	limiter  *rate.Limiter
	lastSeen time.Time
}

type ipRateLimiter struct {
	mu      sync.Mutex
	buckets map[string]*ipBucket
	limit   rate.Limit
	burst   int
}

// RateLimitMiddleware applies a separate token bucket to each client IP.
func RateLimitMiddleware(rps float64, burst int) gin.HandlerFunc {
	limits := &ipRateLimiter{
		buckets: make(map[string]*ipBucket),
		limit:   rate.Limit(rps),
		burst:   burst,
	}
	return func(c *gin.Context) {
		ip := c.ClientIP()
		if parsed := net.ParseIP(ip); parsed != nil {
			ip = parsed.String()
		}
		if !limits.allow(ip) {
			c.AbortWithStatusJSON(http.StatusTooManyRequests, gin.H{
				"error": "rate limit exceeded, please try again shortly",
			})
			return
		}
		c.Next()
	}
}

func (limits *ipRateLimiter) allow(ip string) bool {
	limits.mu.Lock()
	defer limits.mu.Unlock()

	now := time.Now()
	bucket := limits.buckets[ip]
	if bucket == nil {
		if len(limits.buckets) == 0 {
			time.AfterFunc(rateLimitIdle, limits.cleanup)
		}
		bucket = &ipBucket{limiter: rate.NewLimiter(limits.limit, limits.burst)}
		limits.buckets[ip] = bucket
	}
	bucket.lastSeen = now
	return bucket.limiter.AllowN(now, 1)
}

func (limits *ipRateLimiter) cleanup() {
	limits.mu.Lock()
	defer limits.mu.Unlock()

	now := time.Now()
	for ip, bucket := range limits.buckets {
		// A partially refilled bucket would regain tokens early if recreated.
		if now.Sub(bucket.lastSeen) >= rateLimitIdle && bucket.limiter.TokensAt(now) >= float64(limits.burst) {
			delete(limits.buckets, ip)
		}
	}
	if len(limits.buckets) > 0 {
		time.AfterFunc(rateLimitIdle, limits.cleanup)
	}
}
