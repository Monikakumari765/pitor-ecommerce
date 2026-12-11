ALTER TABLE orders
    ADD COLUMN IF NOT EXISTS razorpay_order_id VARCHAR(100),
    ADD COLUMN IF NOT EXISTS razorpay_payment_id VARCHAR(100),
    ADD COLUMN IF NOT EXISTS mock_authorized_payment_id VARCHAR(100);

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_razorpay_order_id
    ON orders(razorpay_order_id)
    WHERE razorpay_order_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_razorpay_payment_id
    ON orders(razorpay_payment_id)
    WHERE razorpay_payment_id IS NOT NULL;
