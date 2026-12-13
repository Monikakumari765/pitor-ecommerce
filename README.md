# Pitor — High-Concurrency E-Commerce Order & Inventory Engine

Pitor is a full-stack storefront and order management system built with React, a Go/Gin API, and PostgreSQL. Its order service keeps inventory changes and order records in the same database transaction, so concurrent checkouts cannot sell stock that is no longer available.

## Live Demo & Deployment

- **Storefront & Admin Dashboard (Vercel):** [https://frontend-ropi.vercel.app](https://frontend-ropi.vercel.app)
- **Backend API & Health Check (Render):** [https://pitor-ecommerce.onrender.com/health](https://pitor-ecommerce.onrender.com/health)
- **Database:** Managed PostgreSQL 16 (Neon)

### Try the demo locally

With [Docker Compose](#quick-start-with-docker-compose), open the [storefront and admin dashboard](http://localhost:3000) or check [API health](http://localhost:8080/health). Sign in as `admin@pitor.com` with `admin123` to explore the local admin dashboard.

The demo catalog contains 21 products, labeled sample reviews, and two seeded promo codes. Coupon usage limits and expiration still apply.

| Code | Discount | Minimum subtotal |
| --- | --- | --- |
| `PITOR10` | 10% off | ₹500 |
| `WELCOME200` | ₹200 off | ₹1,000 |

To deploy your own instance, follow the [Render and Vercel setup](#render--vercel).

## System Architecture Diagram

```mermaid
flowchart LR
    Customer[Customer / Admin] --> UI[React + Vite]
    UI -->|REST + Idempotency-Key| API[Go API · Gin]
    API -->|Admin SSE events| UI
    API -->|pgx transactions and row locks| DB[(PostgreSQL)]
    Reaper[Reservation reaper] -->|Restore expired stock| DB
    API -->|Create order and confirm capture| Razorpay[Razorpay]
```

The browser app is served by Vite during development. The Go API serves `/api` routes, and PostgreSQL stores catalog, inventory, orders, and audit history.

## Tech Stack

| Layer | Technologies |
| --- | --- |
| Backend | Go 1.23+, Gin, pgx/v5, JWT, `golang.org/x/time/rate`, go-pdf/fpdf |
| Database | PostgreSQL 16 in Docker Compose, with row locks, transactions, constraints, and audit indexes |
| Frontend | React 19, Vite, Tailwind CSS, React Router, Axios, Recharts, and Lucide |
| Infrastructure | Multi-stage Dockerfiles, Docker Compose, Nginx, Render, and Vercel |

## Core Engineering Guarantees

- **Pessimistic row-level locking:** checkout reads each inventory row with `SELECT ... FOR UPDATE`. Competing transactions wait for the lock, then check the latest stock value before deducting it. This prevents race conditions and overselling.
- **Header-based idempotency:** `POST /api/orders` requires an `Idempotency-Key` header. A PostgreSQL advisory transaction lock serializes simultaneous requests with the same key, and the unique order key ensures retries return the original order without another stock deduction.
- **TTL inventory reservations:** checkout reserves inventory for ten minutes. A Go background reaper goroutine runs every 30 seconds, claims expired `ACTIVE` rows with `FOR UPDATE SKIP LOCKED`, and atomically restores stock and records the expiry audit event. Order creation confirms an active reservation without deducting available stock a second time.
- **Atomic promo code redemption:** checkout locks the coupon row, validates its eligibility and usage limit, and increments its use count in the same transaction as order creation.
- **Razorpay checkout with mock/live modes:** checkout creates a `PENDING` order, then creates a Razorpay order in mock mode or through Razorpay's Orders API in live mode. Mock checkout provides UPI/QR, card, and netbanking paths with signed payment verification; adding non-placeholder Razorpay keys automatically selects live mode.
- **Asynchronous HMAC-SHA256 payment webhooks:** `POST /api/webhooks/payment` verifies the raw request body with HMAC-SHA256 and constant-time signature comparison before processing `payment.succeeded` or `payment.failed`. Processed event IDs make provider retries idempotent.
- **Order lifecycle state machine:** normal progression is `PENDING` → `PAID` → `PACKED` → `SHIPPED` → `DELIVERED`. A failed payment cancels a pending order and restores stock atomically; `CANCELLED` is terminal.
- **Real-time admin Server-Sent Events:** `GET /api/admin/stream` streams order, order-status, and low-stock events to authenticated admin clients. Low-stock alerts are published when available inventory falls below five units.
- **Append-only inventory audit ledger:** order deductions, reservations, expirations, restocks, payment confirmations, and inventory restorations write rows to `inventory_audit_logs` in the same transaction as the corresponding change. Application APIs provide no update or delete operation for audit entries.
- **Customer self-service cancellation:** `POST /api/orders/{id}/cancel` lets the authenticated owner cancel a `PENDING` or `PAID` order. The order transition, stock restoration, and `CUSTOMER_CANCELLED` audit entries commit atomically; later fulfillment states cannot be cancelled by the customer.
- **Itemized PDF invoices:** customers can download invoices from their order history with line items, discounts, and an included GST breakdown.
- **ACID boundaries:** an order, its items, stock deductions, and deduction audit rows commit together. A failure before commit rolls back the complete checkout.
- **JWT authentication and role checks:** Google sign-in and email/password accounts return signed bearer tokens. Checkout requires an account. The order list, inventory restocking, and order status changes require an `ADMIN` token.

The migration seeds a demo administrator: `admin@pitor.com` / `admin123`. Use it to explore the admin dashboard locally, then replace the demo account credentials and `JWT_SECRET` before deploying.

## Quick Start with Docker Compose

Clone the repository and start PostgreSQL, the Go API, and the React frontend.

```sh
git clone https://github.com/Monikakumari765/pitor-ecommerce.git
cd pitor-ecommerce
docker compose up --build
```

Open [http://localhost:3000](http://localhost:3000). Nginx serves the React single-page app and reverse-proxies `/api/` requests to the Go backend, so browser traffic uses one origin. PostgreSQL data persists in the named `postgres_data` volume. Stop the stack with `Ctrl+C`, or run `docker compose down` in another terminal. The Compose credentials and JWT secret are development defaults; replace them before deployment.

## Live Cloud Deployment

The repository includes a Render Blueprint in [`render.yaml`](render.yaml). Render supports Docker services with an explicit Dockerfile and build context, health checks, generated secrets, and managed PostgreSQL connections referenced from a database resource ([Blueprint reference](https://render.com/docs/blueprint-spec)).

### Render + Vercel

1. Push the repository to GitHub and connect it to Render. In the Render dashboard, choose **New → Blueprint**, select this repository and branch, and apply `render.yaml` from the repository root.
2. The Blueprint explicitly selects the Free plan for both resources. Render Free Postgres expires after 30 days and each workspace can have one active Free database ([Render Free limits](https://render.com/docs/free#free-postgres)). Render creates the managed PostgreSQL database `pitor-db` and the Docker web service `pitor-backend`. The backend gets `DATABASE_URL` from Render's private database connection string, a generated `JWT_SECRET`, and `/health` health checks. The Go application applies the schema migration when it starts.
3. Wait for `pitor-backend` to finish deploying, then copy its public URL, such as `https://pitor-backend.onrender.com`. Confirm that `https://<backend-host>/health` returns `{"database":"connected","status":"ok"}`.
4. In Vercel, import the repository and set the project **Root Directory** to `frontend`. The build command and routing in `frontend/vercel.json` make the storefront call same-origin `/api` routes, which Vercel forwards to the Render backend.
5. If you deploy a separate backend, update the API rewrite destination in `frontend/vercel.json` before deploying the storefront. To connect a browser directly to the API outside this proxy setup, add the frontend's origin to `ALLOWED_ORIGINS`.

6. Replace the seeded administrator credentials before making the storefront available to real users. Then open the Vercel URL and sign in with the updated account.

### Alternative: Neon + Railway

1. Create a PostgreSQL database in Neon and copy its pooled or direct connection URL. Keep the required `pitor_db` database name, or update the integration-test-specific configuration if using another database locally. Neon URLs commonly require `sslmode=require`.
2. Create a Railway service from this repository and set its root directory to `backend` so Railway builds `backend/Dockerfile` with the backend as its Docker context. Configure `DATABASE_URL` with the Neon URL, `JWT_SECRET` and `WEBHOOK_SECRET` with long random values, `ALLOWED_ORIGINS` with the eventual Vercel origin, and `PORT` to the port Railway assigns (or `8080` if configured).
3. Deploy the service and use its public URL for the health check and as the API rewrite destination in `frontend/vercel.json`. Once Vercel assigns the frontend domain, update `ALLOWED_ORIGINS` in Railway and redeploy.

## Local Setup

Use Go 1.23+, Node.js 20.19+ on the 20.x line or 22.12+, npm, and PostgreSQL.

1. Create the local database:

   ```sh
   createdb pitor_db
   ```

2. Configure the Go API. Copy `backend/.env.example` to `backend/.env` and set either `DATABASE_URL` or all five `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, and `DB_NAME` values. The integration tests specifically require `DB_NAME=pitor_db` (or a `DATABASE_URL` whose database is `pitor_db`). The API defaults to port `8080`.

   Checkout uses the included mock credentials by default. Set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` to a real Razorpay key pair and restart the backend to switch to hosted checkout automatically. A Razorpay test key pair opens the provider’s test checkout. For live keys, configure automatic capture in the Razorpay Dashboard.

3. Initialize the schema and seed catalog data:

   ```sh
   cd backend
   go run ./cmd/server
   ```

   The server applies the migrations at startup. The catalog includes 21 seeded products with Unsplash photos and labeled sample reviews. Leave the server running in a terminal.

4. In another terminal, install frontend dependencies and start Vite:

   ```sh
   cd frontend
   cp .env.example .env
   npm ci
   npm run dev
   ```

   Open the local URL printed by Vite, typically `http://localhost:5173`. Set `VITE_API_URL` to the Go API base URL if it differs from the default `http://localhost:8080/api`. Docker Compose builds the frontend with `/api` so Nginx can forward requests on the same origin. Follow the [Firebase setup](frontend/README.md#enable-google-sign-in) to enable Google sign-in.

## Stress and Integration Tests

The service integration tests connect to the local `pitor_db`, create isolated test products, and remove their test rows afterward. Configure database access with `backend/.env` or exported `DATABASE_URL` / `DB_*` variables. Ensure the schema has been initialized using the setup above.

```sh
cd backend
go test -v ./internal/services/...
```

`TestConcurrentCheckoutNoOverselling` starts 20 checkouts behind a shared channel barrier against stock of five and verifies five successful orders, 15 out-of-stock failures, and zero remaining stock. `TestIdempotentOrderCreation` submits the same key twice and verifies that both calls return the same order while stock is deducted once. The package command also runs the service's fast unit tests.

## REST API Reference

The health check is `GET /health`. It returns a JSON status and checks the PostgreSQL connection. Routes in the table use the `/api` prefix. Most request and response bodies use JSON.

| Method | Path | Purpose | Request details | Success |
| --- | --- | --- | --- | --- |
| `POST` | `/auth/register` | Create a customer account | `{"name":"Avery Customer","email":"avery@example.com","password":"example-password"}` | `201` token and user |
| `POST` | `/auth/login` | Sign in | `{"email":"avery@example.com","password":"example-password"}` | `200` token and user |
| `GET` | `/products` | List/filter products, inventory, and ratings | Optional `search`, `category`, `in_stock=true`, and `sort=price_asc\|price_desc\|stock_asc\|top_rated` query parameters | `200` filtered product array |
| `GET` | `/products/{id}/reviews` | List product reviews | Public | `200` review array |
| `POST` | `/products/{id}/reviews` | Write or update a verified-buyer review | Requires a bearer token and a qualifying purchase; `{"rating":5,"comment":"Works well"}` | `200` saved review |
| `GET` | `/wishlist` | List saved products | Requires a bearer token | `200` product array |
| `POST` | `/wishlist/{productId}/toggle` | Save or remove a product | Requires a bearer token | `200` product ID and wishlist state |
| `POST` | `/product-requests` | Submit a sourcing request | Account bearer token or `X-Product-Request-Key`. Send `product_name`, `category`, optional `max_budget` and `details`, and a `contact_email` for guests. Reuse the same optional UUID `id` when retrying. | `201` request and status |
| `GET` | `/product-requests` | List a customer's sourcing requests | Account bearer token or the browser's `X-Product-Request-Key` | `200` request array |
| `GET` | `/delivery-zones/{pincode}` | Verify a pincode with the Postal PIN Code API | Six-digit Indian pincode | `200` district, state and delivery estimate, `400` invalid format, `404` no postal records, or `502` verification could not complete |
| `GET` | `/delivery-locations/search` | Suggest delivery locations | `q` contains a pincode, area, or city | `200` suggested locations |
| `POST` | `/delivery-locations/reverse` | Resolve a device location to an Indian pincode | `{"latitude":22.719,"longitude":75.857}` | `200` area, city, state, and pincode |
| `POST` | `/reservations` | Hold stock for the authenticated account for ten minutes | Bearer token and `{"items":[{"product_id":1,"quantity":1}]}` | `201` reservation ID(s) and expiration |
| `POST` | `/coupons/validate` | Check coupon eligibility and calculate a discount | `{"code":"PITOR10","subtotal":600}` | `200` coupon quote |
| `POST` | `/inventory/{productId}/restock` | Add available stock | Requires an `ADMIN` bearer token; `{"quantity": 10}` | `200` updated inventory |
| `GET` | `/orders` | List orders with their items | Requires an `ADMIN` bearer token | `200` order array |
| `POST` | `/orders` | Create an order | Bearer token and `Idempotency-Key` (1–100 chars), with the account email in the request body | `201` new order; `200` replay |
| `GET` | `/my-orders` | List orders for the authenticated account email | Requires a bearer token | `200` order array with product name, SKU, and image |
| `GET` | `/orders/{id}/invoice` | Download an itemized invoice | Requires a bearer token for the order owner or an admin | `200` PDF attachment |
| `POST` | `/orders/{id}/cancel` | Cancel the authenticated customer's order | Requires a bearer token; only `PENDING` and `PAID` orders can be cancelled | `200` cancelled order; inventory is restored |
| `POST` | `/orders/{id}/simulate-payment` | Simulate a legacy payment outcome in mock mode | Admin bearer token and `{"event_type":"payment.succeeded"}` or `{"event_type":"payment.failed"}` | `200` payment event result and order status |
| `POST` | `/payments/razorpay/create-order` | Create or reuse a Razorpay payment order for a pending Pitor order | Bearer token for the order owner, `{"order_id":123}`, and the same `Idempotency-Key` header used to create the Pitor order | `200` Razorpay order ID, amount in paise, key ID, and mode |
| `POST` | `/payments/razorpay/mock-authorize` | Authorize a mock payment or cancel it and restore stock | Bearer token for the order owner, mock mode only, and `{"razorpay_order_id":"order_mock_...","status":"success"}` or `"failed"` | `200` mock payment ID, Razorpay-compatible signature, and order status |
| `POST` | `/payments/razorpay/verify` | Verify a Razorpay signature, confirm capture in live mode, and atomically mark the order paid | Bearer token for the order owner and `order_id`, `razorpay_order_id`, `razorpay_payment_id`, and `razorpay_signature` | `200` verified order status and payment ID |
| `POST` | `/webhooks/payment` | Process a signed payment event | `X-Pitor-Signature` is the lowercase hex HMAC-SHA256 of the exact raw JSON body, keyed with `WEBHOOK_SECRET` | `200` processed or duplicate event result |
| `POST` | `/admin/stream-ticket` | Create a one-time ticket for the admin event stream | Requires an `ADMIN` bearer token | `200` short-lived ticket |
| `GET` | `/admin/stream` | Receive live admin events over SSE | Requires a valid one-time `ticket` query parameter | `text/event-stream` |
| `GET` | `/admin/audit-logs` | List the latest inventory changes with product names and SKUs | Requires an `ADMIN` bearer token | `200` audit log array (up to 100 entries) |
| `GET` | `/admin/analytics` | Get seven days of revenue, sales by category, and the five best-selling products | Requires an `ADMIN` bearer token | `200` with `daily_revenue`, `category_sales`, and `top_products` |
| `POST` | `/admin/products` | Create a product, initialize inventory, and record its starting stock | Requires an `ADMIN` bearer token; fields: `sku`, `name`, `category`, `price`, `image_url`, `initial_stock` | `201` created product |
| `PATCH` | `/orders/{id}/status` | Advance or cancel an order | Requires an `ADMIN` bearer token; `{"status": "PAID"}` | `200` updated order |

Send the account token on protected requests as `Authorization: Bearer <token>`. The login and registration response contains `token` and `user` fields.

The storefront generates a random 32-byte key (64 hexadecimal characters) for guest product requests. Keep it private to the browser. The API stores a hash of the key and returns only requests belonging to that browser or the signed-in account. New requests start as `Received`. History displays the saved status as sourcing progresses.

Login, registration, Firebase token exchange, and order creation each allow a burst of five requests per IP and refill at five requests per minute. Public API routes share a 60-request burst and refill at 60 requests per minute. Rate limits apply per backend instance. Behind a reverse proxy, set `TRUSTED_PROXY_CIDRS` to the comma-separated addresses or networks of your forwarding proxies so the backend can use client IPs from `X-Forwarded-For`.

Example checkout:

```http
POST /api/orders
Authorization: Bearer <token>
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

Bundle orders can include `bundle_product_ids`, an array containing three distinct cart product IDs per bundle. The server validates quantities and applies 15% off each bundle using catalog prices. Coupons apply to the subtotal after bundle savings.

The storefront uses the [Postal PIN Code API](https://www.postalpincode.in/Api-Details) to verify Indian pincodes and look up their district and state. Indore and Patna get express delivery in 1–2 days. All other valid pincodes get standard delivery in 3–5 business days. The header, location modal, product checker, cart, and checkout use the selected pincode’s estimate. The delivery checker displays the payment availability message for each tier. Checkout currently processes online payments through Razorpay.

Delivery is ₹49 for merchandise subtotals above ₹0 and below ₹499 across all tiers. The cart shows progress toward free delivery, and bundle savings and promo codes are applied to merchandise after the delivery threshold is evaluated. The server calculates and stores the delivery fee when it creates the order. Razorpay uses the stored payable total.

**Change Location** stores its address book and selection in the current browser, scoped to the Firebase UID or Pitor account when signed in. Detection requires browser location permission and a secure context (HTTPS or local development). It uses [OpenStreetMap Nominatim](https://operations.osmfoundation.org/policies/nominatim/) only after the shopper clicks Detect. The optional backend `NOMINATIM_REVERSE_URL` points to a compatible reverse-geocoding service.

The legacy simulator accepts `payment.succeeded` and `payment.failed` for orders without a Razorpay order ID. The legacy webhook validates `X-Pitor-Signature` against the exact request body with `WEBHOOK_SECRET`. Razorpay Checkout uses the Razorpay verification endpoint.

The admin dashboard obtains a short-lived, single-use stream ticket and then subscribes with `EventSource`. New orders, order status changes, and low-stock threshold events refresh the live dashboard; low-stock events also display a banner.

The admin inventory area includes product creation and the audit ledger. The Orders tab filters by status and exports the currently filtered orders to `pitor-orders-report.csv`.

The customer order-history route scopes results to the email address on the authenticated account. Customer cancellation is atomic with stock restoration and is rejected with `409` once fulfillment has advanced beyond `PAID`.

## Repository Layout

- `backend/cmd/server` — API startup and environment loading
- `backend/internal/handlers` — Gin REST handlers
- `backend/internal/services` — order, stock, and lifecycle business logic
- `backend/migrations` — PostgreSQL schema and seed data
- `frontend/src` — React storefront and admin interface
