# Pitor — High-Concurrency E-Commerce Order & Inventory Engine

Pitor is a full-stack storefront and order management system built with React, a Go/Gin API, and PostgreSQL. Its order service keeps inventory changes and order records in the same database transaction, so concurrent checkouts cannot sell stock that is no longer available.

## System Architecture Diagram

```mermaid
flowchart LR
    Customer[Customer / Admin] --> UI[React + Vite]
    UI -->|REST + Idempotency-Key| API[Go API · Gin]
    API -->|pgx transactions| DB[(PostgreSQL)]
    DB --- Locks[SELECT ... FOR UPDATE row locks]
    DB --- ACID[ACID order + inventory + audit transaction]
```

The browser app is served by Vite during development. The Go API serves `/api` routes, and PostgreSQL stores catalog, inventory, orders, and audit history.

## Core Engineering Guarantees

- **Pessimistic row-level locking:** checkout reads each inventory row with `SELECT ... FOR UPDATE`. Competing transactions wait for the lock, then check the latest stock value before deducting it. This prevents race conditions and overselling.
- **Header-based idempotency:** `POST /api/orders` requires an `Idempotency-Key` header. A PostgreSQL advisory transaction lock serializes simultaneous requests with the same key, and the unique order key ensures retries return the original order without another stock deduction.
- **Order lifecycle state machine:** normal progression is `PENDING` → `PAID` → `PACKED` → `SHIPPED` → `DELIVERED`. An order can be cancelled before delivery; `CANCELLED` is terminal. Cancellation restores its item quantities in the same transaction as the status update.
- **Inventory audit history:** every order deduction, restock, and cancellation restoration writes a row to `inventory_audit_logs` in the same transaction as the inventory change.
- **ACID boundaries:** an order, its items, stock deductions, and deduction audit rows commit together. A failure before commit rolls back the complete checkout.
- **JWT authentication and role checks:** account registration and login return signed bearer tokens. Inventory restocking and order status changes require a valid `ADMIN` token; product browsing and guest checkout remain public.

The migration seeds a demo administrator: `admin@pitor.com` / `admin123`. Use it to explore the admin dashboard locally, then replace the demo account credentials and `JWT_SECRET` before deploying.

## Quick Start with Docker Compose

From the repository root, build and start PostgreSQL, the Go API, and the React frontend:

```sh
docker compose up --build
```

Open [http://localhost:3000](http://localhost:3000). Nginx serves the React single-page app and reverse-proxies `/api/` requests to the Go backend, so browser traffic uses one origin. PostgreSQL data persists in the named `postgres_data` volume. Stop the stack with `Ctrl+C`, or run `docker compose down` in another terminal. The Compose credentials and JWT secret are development defaults; replace them before deployment.

## Local Setup

Requirements: Go 1.23+, Node.js with npm, and PostgreSQL.

1. Create the local database:

   ```sh
   createdb pitor_db
   ```

2. Configure the Go API. Copy `backend/.env.example` to `backend/.env` and set either `DATABASE_URL` or all five `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, and `DB_NAME` values. The integration tests specifically require `DB_NAME=pitor_db` (or a `DATABASE_URL` whose database is `pitor_db`). The API defaults to port `8080`.

3. Initialize the schema and seed catalog data:

   ```sh
   cd backend
   go run ./cmd/server
   ```

   The server applies `migrations/001_init_schema.sql` at startup. Leave it running in a terminal.

4. In another terminal, install frontend dependencies and start Vite:

   ```sh
   cd frontend
   cp .env.example .env
   npm ci
   npm run dev
   ```

   Open the local URL printed by Vite (typically `http://localhost:5173`). The frontend uses `VITE_API_URL` when set and otherwise calls `http://localhost:8080/api`.

## Stress and Integration Tests

The service integration tests connect to the local `pitor_db`, create isolated test products, and remove their test rows afterward. Configure database access with `backend/.env` or exported `DATABASE_URL` / `DB_*` variables. Ensure the schema has been initialized using the setup above.

```sh
cd backend
go test -v ./internal/services/...
```

`TestConcurrentCheckoutNoOverselling` starts 20 checkouts behind a shared channel barrier against stock of five and verifies five successful orders, 15 out-of-stock failures, and zero remaining stock. `TestIdempotentOrderCreation` submits the same key twice and verifies that both calls return the same order while stock is deducted once. The package command also runs the service's fast unit tests.

## REST API Reference

All routes are prefixed with `/api`. Request and response bodies use JSON.

| Method | Path | Purpose | Request details | Success |
| --- | --- | --- | --- | --- |
| `POST` | `/auth/register` | Create a customer account | `{"name":"Avery Customer","email":"avery@example.com","password":"example-password"}` | `201` token and user |
| `POST` | `/auth/login` | Sign in | `{"email":"avery@example.com","password":"example-password"}` | `200` token and user |
| `GET` | `/products` | List products and current inventory | No body | `200` product array |
| `POST` | `/inventory/{productId}/restock` | Add available stock | Requires an `ADMIN` bearer token; `{"quantity": 10}` | `200` updated inventory |
| `GET` | `/orders` | List orders with their items | No body | `200` order array |
| `POST` | `/orders` | Create an order | Requires `Idempotency-Key` (1–100 chars); body shown below | `201` new order; `200` replay |
| `PATCH` | `/orders/{id}/status` | Advance or cancel an order | Requires an `ADMIN` bearer token; `{"status": "PAID"}` | `200` updated order |

Send admin credentials on protected requests as `Authorization: Bearer <token>`. The login and registration response contains `token` and `user` fields.

Example checkout:

```http
POST /api/orders
Content-Type: application/json
Idempotency-Key: checkout-unique-client-token

{
  "customer_name": "Avery Customer",
  "customer_email": "avery@example.com",
  "shipping_address": {"street": "1 Main Street", "city": "Springfield"},
  "items": [{"product_id": 1, "quantity": 1}]
}
```

Order status updates accept `PENDING` → `PAID` → `PACKED` → `SHIPPED` → `DELIVERED`, or `CANCELLED` from any state before delivery. Invalid transitions return `409`. A checkout without enough stock also returns `409`; invalid request data returns `400`, and missing products or orders return `404`.

## Repository Layout

- `backend/cmd/server` — API startup and environment loading
- `backend/internal/handlers` — Gin REST handlers
- `backend/internal/services` — order, stock, and lifecycle business logic
- `backend/migrations` — PostgreSQL schema and seed data
- `frontend/src` — React storefront and admin interface
