package services

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"log"
	"sort"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrInvalidReservation = errors.New("invalid stock reservation")
	ErrReservationExpired = errors.New("stock reservation expired")
)

type ReservationItem struct {
	ProductID int `json:"product_id"`
	Quantity  int `json:"quantity"`
}

type StockReservation struct {
	ReservationID string    `json:"reservation_id"`
	ProductID     int       `json:"-"`
	Quantity      int       `json:"-"`
	ExpiresAt     time.Time `json:"expires_at"`
}

type ReservationService struct {
	pool   *pgxpool.Pool
	broker *EventBroker
}

func NewReservationService(pool *pgxpool.Pool, brokers ...*EventBroker) *ReservationService {
	service := &ReservationService{pool: pool}
	if len(brokers) > 0 {
		service.broker = brokers[0]
	}
	return service
}

func (service *ReservationService) ReserveStock(
	ctx context.Context,
	items []ReservationItem,
	customerEmail string,
) ([]StockReservation, error) {
	return service.reserveStockWithTTL(ctx, items, customerEmail, 10*time.Minute)
}

func (service *ReservationService) reserveStockWithTTL(
	ctx context.Context,
	items []ReservationItem,
	customerEmail string,
	ttl time.Duration,
) ([]StockReservation, error) {
	if len(items) == 0 || len(customerEmail) > 255 || ttl.Microseconds() <= 0 {
		return nil, ErrInvalidOrder
	}
	quantities := make(map[int]int, len(items))
	for _, item := range items {
		if item.ProductID <= 0 || item.Quantity <= 0 {
			return nil, ErrInvalidOrder
		}
		quantities[item.ProductID] += item.Quantity
	}
	productIDs := sortedProductIDs(quantities)

	// Expire overdue reservations before allocating new stock so a customer can
	// reserve immediately when their countdown reaches zero.
	if err := expireReservations(ctx, service.pool); err != nil {
		return nil, fmt.Errorf("release expired reservations before reserve: %w", err)
	}

	tx, err := service.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return nil, fmt.Errorf("begin stock reservation: %w", err)
	}
	defer tx.Rollback(context.Background())

	availableStockByProduct := make(map[int]int, len(productIDs))
	for _, productID := range productIDs {
		var availableStock, reservedStock int
		if err := tx.QueryRow(ctx,
			`SELECT available_stock, reserved_stock FROM inventory WHERE product_id = $1 FOR UPDATE`, productID,
		).Scan(&availableStock, &reservedStock); errors.Is(err, pgx.ErrNoRows) {
			return nil, fmt.Errorf("%w: product %d", ErrProductNotFound, productID)
		} else if err != nil {
			return nil, fmt.Errorf("lock inventory for product %d: %w", productID, err)
		}
		if availableStock < quantities[productID] {
			return nil, fmt.Errorf("%w: product %d", ErrOutOfStock, productID)
		}
		availableStockByProduct[productID] = availableStock
	}

	reservations := make([]StockReservation, 0, len(productIDs))
	for _, productID := range productIDs {
		quantity := quantities[productID]
		if _, err := tx.Exec(ctx,
			`UPDATE inventory
			 SET available_stock = available_stock - $1,
			     reserved_stock = reserved_stock + $1,
			     updated_at = NOW()
			 WHERE product_id = $2`, quantity, productID,
		); err != nil {
			return nil, fmt.Errorf("move product %d stock to reservation: %w", productID, err)
		}
		reservationID, err := newReservationID()
		if err != nil {
			return nil, fmt.Errorf("generate reservation ID: %w", err)
		}
		var expiresAt time.Time
		if err := tx.QueryRow(ctx,
			`INSERT INTO stock_reservations
			 (id, product_id, quantity, customer_email, status, expires_at)
			 VALUES ($1, $2, $3, NULLIF($4, ''), 'ACTIVE',
			         NOW() + $5 * INTERVAL '1 microsecond')
			 RETURNING expires_at`,
			reservationID, productID, quantity, strings.TrimSpace(customerEmail), ttl.Microseconds(),
		).Scan(&expiresAt); err != nil {
			return nil, fmt.Errorf("insert reservation for product %d: %w", productID, err)
		}
		if _, err := tx.Exec(ctx,
			`INSERT INTO inventory_audit_logs (product_id, change_amount, reason)
			 VALUES ($1, $2, 'STOCK_RESERVED')`, productID, -quantity,
		); err != nil {
			return nil, fmt.Errorf("audit reservation for product %d: %w", productID, err)
		}
		reservations = append(reservations, StockReservation{
			ReservationID: reservationID,
			ProductID:     productID,
			Quantity:      quantity,
			ExpiresAt:     expiresAt,
		})
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit stock reservation: %w", err)
	}
	if service.broker != nil {
		for _, productID := range productIDs {
			stockAfterReservation := availableStockByProduct[productID] - quantities[productID]
			if stockAfterReservation < 5 {
				service.broker.PublishEvent(Event{
					Type:           "LOW_STOCK_ALERT",
					ProductID:      productID,
					AvailableStock: stockAfterReservation,
				})
			}
		}
	}
	return reservations, nil
}

// StartReservationReaper periodically restores stock for expired reservations.
// It returns when ctx is cancelled so the server can shut down cleanly.
func StartReservationReaper(ctx context.Context, pool *pgxpool.Pool) {
	ticker := time.NewTicker(30 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if err := expireReservations(ctx, pool); err != nil && ctx.Err() == nil {
				log.Printf("reservation reaper: %v", err)
			}
		}
	}
}

func expireReservations(ctx context.Context, pool *pgxpool.Pool) error {
	const batchSize = 500
	for {
		tx, err := pool.BeginTx(ctx, pgx.TxOptions{})
		if err != nil {
			return fmt.Errorf("begin expiration batch: %w", err)
		}

		rows, err := tx.Query(ctx,
			`SELECT id::text, product_id, quantity
			 FROM stock_reservations
			 WHERE status = 'ACTIVE' AND expires_at < NOW()
			 ORDER BY product_id, id
			 LIMIT $1
			 FOR UPDATE SKIP LOCKED`, batchSize,
		)
		if err != nil {
			_ = tx.Rollback(ctx)
			return fmt.Errorf("find expired reservations: %w", err)
		}
		type expiredReservation struct {
			id        string
			productID int
			quantity  int
		}
		expired := make([]expiredReservation, 0, batchSize)
		for rows.Next() {
			var reservation expiredReservation
			if err := rows.Scan(&reservation.id, &reservation.productID, &reservation.quantity); err != nil {
				rows.Close()
				_ = tx.Rollback(ctx)
				return fmt.Errorf("scan expired reservation: %w", err)
			}
			expired = append(expired, reservation)
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			_ = tx.Rollback(ctx)
			return fmt.Errorf("read expired reservations: %w", err)
		}
		rows.Close()

		if len(expired) == 0 {
			if err := tx.Commit(ctx); err != nil {
				return fmt.Errorf("commit empty expiration batch: %w", err)
			}
			return nil
		}

		for _, reservation := range expired {
			if _, err := tx.Exec(ctx,
				`UPDATE stock_reservations SET status = 'EXPIRED' WHERE id = $1::uuid`, reservation.id,
			); err != nil {
				_ = tx.Rollback(ctx)
				return fmt.Errorf("expire reservation %s: %w", reservation.id, err)
			}
			commandTag, err := tx.Exec(ctx,
				`UPDATE inventory
			 SET available_stock = available_stock + $1,
			     reserved_stock = reserved_stock - $1,
			     updated_at = NOW()
			 WHERE product_id = $2 AND reserved_stock >= $1`, reservation.quantity, reservation.productID,
			)
			if err != nil {
				_ = tx.Rollback(ctx)
				return fmt.Errorf("restore expired stock for product %d: %w", reservation.productID, err)
			}
			if commandTag.RowsAffected() != 1 {
				_ = tx.Rollback(ctx)
				return fmt.Errorf("restore expired reservation %s: inventory reservation balance is inconsistent", reservation.id)
			}
			if _, err := tx.Exec(ctx,
				`INSERT INTO inventory_audit_logs (product_id, change_amount, reason)
				 VALUES ($1, $2, 'RESERVATION_EXPIRED')`, reservation.productID, reservation.quantity,
			); err != nil {
				_ = tx.Rollback(ctx)
				return fmt.Errorf("audit expired reservation %s: %w", reservation.id, err)
			}
		}
		if err := tx.Commit(ctx); err != nil {
			return fmt.Errorf("commit expiration batch: %w", err)
		}
		if len(expired) < batchSize {
			return nil
		}
	}
}

func sortedProductIDs(quantities map[int]int) []int {
	productIDs := make([]int, 0, len(quantities))
	for productID := range quantities {
		productIDs = append(productIDs, productID)
	}
	sort.Ints(productIDs)
	return productIDs
}

func newReservationID() (string, error) {
	var id [16]byte
	if _, err := rand.Read(id[:]); err != nil {
		return "", err
	}
	id[6] = (id[6] & 0x0f) | 0x40
	id[8] = (id[8] & 0x3f) | 0x80
	return fmt.Sprintf("%08x-%04x-%04x-%04x-%012x",
		id[0:4], id[4:6], id[6:8], id[8:10], id[10:16]), nil
}
