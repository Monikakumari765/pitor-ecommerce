CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    email VARCHAR(320) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('CUSTOMER', 'ADMIN')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO users (name, email, password_hash, role)
VALUES (
    'Pitor Admin',
    'admin@pitor.com',
    '$2a$10$fCIlutlfSgc/Jnsheo8/POpxDqE6ZNkuq9m41FFuXD4OD5Fdv6Q1S',
    'ADMIN'
)
ON CONFLICT (email) DO NOTHING;

CREATE TABLE IF NOT EXISTS products (
    id SERIAL PRIMARY KEY,
    sku VARCHAR(100) NOT NULL UNIQUE,
    name VARCHAR(200) NOT NULL,
    category VARCHAR(100) NOT NULL,
    price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
    image_url TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory (
    product_id INT PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
    available_stock INT NOT NULL CHECK (available_stock >= 0),
    reserved_stock INT NOT NULL DEFAULT 0 CHECK (reserved_stock >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
    id SERIAL PRIMARY KEY,
    idempotency_key VARCHAR(100) NOT NULL UNIQUE,
    customer_name VARCHAR(200) NOT NULL,
    customer_email VARCHAR(320) NOT NULL,
    shipping_address TEXT NOT NULL,
    total_amount NUMERIC(10, 2) NOT NULL CHECK (total_amount >= 0),
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'PAID', 'PACKED', 'SHIPPED', 'DELIVERED', 'CANCELLED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_items (
    id SERIAL PRIMARY KEY,
    order_id INT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id INT NOT NULL REFERENCES products(id),
    quantity INT NOT NULL CHECK (quantity > 0),
    unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price >= 0)
);

CREATE TABLE IF NOT EXISTS inventory_audit_logs (
    id SERIAL PRIMARY KEY,
    product_id INT NOT NULL REFERENCES products(id),
    change_amount INT NOT NULL CHECK (change_amount <> 0),
    reason VARCHAR(100) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_inventory_audit_product_created
    ON inventory_audit_logs(product_id, created_at DESC);

INSERT INTO products (sku, name, category, price, image_url)
VALUES
    ('PIT-ELEC-001', 'Wireless Earbuds Pro', 'Electronics', 79.99, ''),
    ('PIT-ELEC-002', 'Smart Watch Series X', 'Electronics', 129.99, ''),
    ('PIT-BAG-001', 'Laptop Travel Backpack', 'Fashion', 64.50, ''),
    ('PIT-SPO-001', 'Running Sneakers', 'Sports & Outdoors', 89.00, ''),
    ('PIT-HOME-001', 'Minimalist Desk Lamp', 'Home & Living', 42.00, ''),
    ('PIT-BEAUTY-001', 'Hydrating Skincare Kit', 'Beauty & Personal Care', 45.99, '')
ON CONFLICT (sku) DO NOTHING;

INSERT INTO inventory (product_id, available_stock)
SELECT product.id, seed.available_stock
FROM (
    VALUES
        ('PIT-ELEC-001', 24),
        ('PIT-ELEC-002', 15),
        ('PIT-BAG-001', 18),
        ('PIT-SPO-001', 30),
        ('PIT-HOME-001', 12),
        ('PIT-BEAUTY-001', 20)
) AS seed(sku, available_stock)
JOIN products AS product ON product.sku = seed.sku
ON CONFLICT (product_id) DO NOTHING;
