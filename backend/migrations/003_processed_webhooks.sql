CREATE TABLE IF NOT EXISTS processed_webhooks (
    event_id VARCHAR(100) PRIMARY KEY,
    processed_at TIMESTAMP NOT NULL DEFAULT NOW()
);
