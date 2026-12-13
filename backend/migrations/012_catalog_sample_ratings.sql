-- Refresh only labeled demo reviews from disabled seed accounts.
UPDATE product_reviews AS review
SET rating = 5
FROM products AS product, users AS author
WHERE review.product_id = product.id
  AND review.user_id = author.id
  AND review.is_sample
  AND review.rating = 4
  AND author.email LIKE '%@catalog-seed.pitor.invalid'
  AND author.password_hash = '!catalog-sample-disabled!'
  AND product.sku IN (
      'PIT-ELEC-001', 'PIT-ELEC-002', 'PIT-SPO-001', 'PIT-HOME-001', 'PIT-BEAUTY-001',
      'ELEC-105', 'ELEC-106', 'FASH-202', 'HOME-302', 'SPORT-402', 'SPORT-403',
      'CARE-501', 'CARE-502', 'BOOK-601', 'BOOK-602'
  );

INSERT INTO users (name, email, password_hash, role)
VALUES ('Pitor sample', 'editorial@catalog-seed.pitor.invalid', '!catalog-sample-disabled!', 'CUSTOMER')
ON CONFLICT (email) DO NOTHING;

INSERT INTO product_reviews (product_id, user_id, user_name, rating, comment, is_sample)
SELECT product.id, author.id, author.name, 5, sample.comment, TRUE
FROM (VALUES
    ('PIT-AW-01', 'The cotton Oxford weave gives this shirt structure, and the curved hem works tucked in or worn loose.'),
    ('PIT-AW-02', 'The smooth cotton jersey and straight cut make this tee easy to layer under an open shirt.'),
    ('PIT-AW-03', 'The ribbed knit gives this sweater texture, and the relaxed shape leaves room for a shirt underneath.'),
    ('PIT-AW-04', 'The washed cotton has a broken-in finish. The adjustable strap lets you change the fit.'),
    ('PIT-EC-01', 'A slim billfold with stitched edges and a folded note compartment. Its compact profile suits a front pocket.'),
    ('PIT-EC-02', 'The flat woven pouch groups small items like pens and charging cables without taking up much room in a tote.'),
    ('PIT-EC-03', 'The low-profile metal loop keeps everyday keys together and slips easily into a pocket.'),
    ('PIT-HL-01', 'The rounded rim and warm glaze give the bowl a simple finish for soup, grain bowls, or side dishes.'),
    ('PIT-HL-02', 'The narrow opening suits a single stem or a small bundle of dried grasses.'),
    ('PIT-HL-03', 'The shallow raised edge helps group small bowls or hold keys and other pieces on a console.'),
    ('PIT-HL-04', 'The pair of woven linen napkins has stitched hems and a natural texture that works with everyday tableware.'),
    ('PIT-WP-01', 'The solid bar fits neatly beside a sink and has a mild botanical scent.'),
    ('PIT-WP-02', 'The coarse mineral salts come in a wide-mouth glass jar that can be reused.'),
    ('PIT-WP-03', 'The cotton terry loops give this small hand towel a plush texture, with a neat woven border.')
) AS sample(sku, comment)
JOIN products AS product ON product.sku = sample.sku
JOIN users AS author ON author.email = 'editorial@catalog-seed.pitor.invalid'
    AND author.password_hash = '!catalog-sample-disabled!'
ON CONFLICT (product_id, user_id) DO UPDATE
SET comment = EXCLUDED.comment
WHERE product_reviews.is_sample AND product_reviews.comment = 'Sample catalog rating.';
