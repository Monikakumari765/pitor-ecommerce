CREATE TABLE IF NOT EXISTS coupons (
    id SERIAL PRIMARY KEY,
    code VARCHAR(50) UNIQUE NOT NULL,
    discount_type VARCHAR(20) NOT NULL CHECK (discount_type IN ('PERCENTAGE', 'FIXED')),
    discount_value NUMERIC(10, 2) NOT NULL CHECK (
        discount_value > 0 AND (discount_type <> 'PERCENTAGE' OR discount_value <= 100)
    ),
    min_order_amount NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (min_order_amount >= 0),
    max_uses INT NOT NULL CHECK (max_uses > 0),
    used_count INT NOT NULL DEFAULT 0 CHECK (used_count >= 0 AND used_count <= max_uses),
    expires_at TIMESTAMP NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE
);

ALTER TABLE orders
    ADD COLUMN IF NOT EXISTS coupon_code VARCHAR(50),
    ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(10, 2) NOT NULL DEFAULT 0;

INSERT INTO coupons (code, discount_type, discount_value, min_order_amount, max_uses, expires_at)
VALUES
    ('PITOR10', 'PERCENTAGE', 10, 500, 100, (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') + INTERVAL '1 year'),
    ('WELCOME200', 'FIXED', 200, 1000, 50, (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') + INTERVAL '1 year')
ON CONFLICT (code) DO NOTHING;
