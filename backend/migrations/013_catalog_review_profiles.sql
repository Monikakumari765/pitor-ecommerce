-- Demo review profiles are separate from customer review rows.
CREATE TABLE IF NOT EXISTS catalog_review_profiles (
    sku VARCHAR(100) PRIMARY KEY REFERENCES products(sku) ON UPDATE CASCADE ON DELETE CASCADE,
    rating_tenths INT NOT NULL CHECK (rating_tenths BETWEEN 42 AND 49),
    review_count INT NOT NULL CHECK (review_count BETWEEN 10 AND 100)
);

INSERT INTO catalog_review_profiles (sku, rating_tenths, review_count)
SELECT seed.sku, seed.rating_tenths, seed.review_count
FROM (VALUES
    ('PIT-AW-01', 48, 51),
    ('PIT-AW-02', 46, 42),
    ('PIT-AW-03', 47, 64),
    ('PIT-AW-04', 43, 19),
    ('PIT-EC-01', 47, 38),
    ('PIT-EC-02', 44, 26),
    ('PIT-EC-03', 42, 16),
    ('PIT-HL-01', 48, 56),
    ('PIT-HL-02', 45, 28),
    ('PIT-HL-03', 46, 34),
    ('PIT-HL-04', 47, 31),
    ('PIT-WP-01', 46, 47),
    ('PIT-WP-02', 44, 23),
    ('PIT-WP-03', 45, 37),
    ('PIT-ELEC-001', 45, 58),
    ('PIT-ELEC-002', 42, 33),
    ('PIT-BAG-001', 47, 62),
    ('PIT-SPO-001', 46, 49),
    ('PIT-HOME-001', 44, 35),
    ('PIT-BEAUTY-001', 43, 24),
    ('ELEC-104', 48, 71),
    ('ELEC-105', 45, 30),
    ('ELEC-106', 44, 45),
    ('FASH-201', 49, 83),
    ('FASH-202', 43, 27),
    ('HOME-301', 49, 76),
    ('HOME-302', 46, 39),
    ('SPORT-401', 47, 59),
    ('SPORT-402', 42, 22),
    ('SPORT-403', 45, 43),
    ('CARE-501', 46, 48),
    ('CARE-502', 43, 36),
    ('BOOK-601', 45, 52),
    ('BOOK-602', 44, 21),
    ('BOOK-603', 48, 29)
) AS seed(sku, rating_tenths, review_count)
JOIN products AS product ON product.sku = seed.sku
ON CONFLICT (sku) DO NOTHING;
