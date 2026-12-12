CREATE TABLE IF NOT EXISTS delivery_zones (
    pincode VARCHAR(10) PRIMARY KEY,
    city VARCHAR(100) NOT NULL,
    eta_minutes INT NOT NULL CHECK (eta_minutes > 0),
    express_available BOOLEAN NOT NULL DEFAULT FALSE
);

INSERT INTO delivery_zones (pincode, city, eta_minutes, express_available)
VALUES ('800001', 'Patna', 12, TRUE), ('110001', 'New Delhi', 15, TRUE),
       ('560001', 'Bengaluru', 14, TRUE), ('400001', 'Mumbai', 18, TRUE)
ON CONFLICT (pincode) DO NOTHING;

CREATE TABLE IF NOT EXISTS user_addresses (
    id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    label VARCHAR(30) NOT NULL,
    full_name VARCHAR(100) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    address_line TEXT NOT NULL,
    city VARCHAR(100) NOT NULL,
    pincode VARCHAR(10) NOT NULL,
    is_default BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS user_addresses_user_id_idx ON user_addresses(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS user_addresses_one_default_idx ON user_addresses(user_id) WHERE is_default;
