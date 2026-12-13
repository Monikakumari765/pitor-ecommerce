CREATE TABLE IF NOT EXISTS product_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    browser_key_hash BYTEA,
    product_name VARCHAR(160) NOT NULL,
    category VARCHAR(40) NOT NULL CHECK (category IN (
        'Apparel & Wardrobe', 'Everyday Carry & Accessories', 'Home & Living',
        'Wellness & Personal Care', 'Other'
    )),
    max_budget NUMERIC(10, 2) CHECK (max_budget > 0 AND max_budget <= 1000000),
    details VARCHAR(2000) NOT NULL DEFAULT '',
    contact_email VARCHAR(320) NOT NULL,
    status TEXT NOT NULL DEFAULT 'Received' CHECK (status IN ('Received', 'Sourcing', 'Available')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK ((user_id IS NULL) <> (browser_key_hash IS NULL)),
    CHECK (browser_key_hash IS NULL OR octet_length(browser_key_hash) = 32)
);

CREATE INDEX IF NOT EXISTS product_requests_user_created_idx
    ON product_requests (user_id, created_at DESC) WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS product_requests_browser_created_idx
    ON product_requests (browser_key_hash, created_at DESC) WHERE browser_key_hash IS NOT NULL;
