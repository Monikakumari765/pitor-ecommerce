ALTER TABLE product_reviews ADD COLUMN IF NOT EXISTS is_sample BOOLEAN NOT NULL DEFAULT FALSE;

INSERT INTO products (sku, name, category, price, image_url)
VALUES
    ('ELEC-104', 'Studio Wireless Headphones', 'Electronics', 3999, 'https://images.unsplash.com/photo-1789335961687-09d865beebec?auto=format&fit=max&w=1000&q=84'),
    ('ELEC-105', 'Compact Mechanical Shortcut Keypad', 'Electronics', 1799, 'https://images.unsplash.com/photo-1781005675314-5fb056505db2?auto=format&fit=max&w=1000&q=84'),
    ('ELEC-106', 'Pocket Bluetooth Speaker', 'Electronics', 2299, 'https://images.unsplash.com/photo-1732229033839-c76b4071c449?auto=format&fit=max&w=1000&q=84'),
    ('FASH-201', 'Weekender Canvas Tote', 'Fashion', 749, 'https://images.unsplash.com/photo-1772890753143-24991d807710?auto=format&fit=max&w=1000&q=84'),
    ('FASH-202', 'Classic Square Sunglasses', 'Fashion', 1199, 'https://images.unsplash.com/photo-1588768897961-332c50c55d18?auto=format&fit=max&w=1000&q=84'),
    ('HOME-301', 'Everyday Ceramic Mug', 'Home & Living', 449, 'https://images.unsplash.com/photo-1615174111727-b165bfe654a3?auto=format&fit=max&w=1000&q=84'),
    ('HOME-302', 'Warm Amber Jar Candle', 'Home & Living', 899, 'https://images.unsplash.com/photo-1760804876380-9a98aabb8ed4?auto=format&fit=max&w=1000&q=84'),
    ('SPORT-401', 'Cushioned Yoga Mat', 'Sports & Outdoors', 1499, 'https://images.unsplash.com/photo-1767605545968-a102fc151b08?auto=format&fit=max&w=1000&q=84'),
    ('SPORT-402', 'Grip Dumbbell Pair', 'Sports & Outdoors', 2499, 'https://images.unsplash.com/photo-1638536534782-6c7cf0802d1b?auto=format&fit=max&w=1000&q=84'),
    ('SPORT-403', 'Trail Steel Vacuum Bottle', 'Sports & Outdoors', 999, 'https://images.unsplash.com/photo-1730703136456-8bffc44d835c?auto=format&fit=max&w=1000&q=84'),
    ('CARE-501', 'Daily Face Serum', 'Beauty & Personal Care', 799, 'https://images.unsplash.com/photo-1793539267230-fb7484cb5806?auto=format&fit=max&w=1000&q=84'),
    ('CARE-502', 'Everyday Sunscreen', 'Beauty & Personal Care', 699, 'https://images.unsplash.com/photo-1738721797050-f4f1fb63acd7?auto=format&fit=max&w=1000&q=84'),
    ('BOOK-601', 'Spiral Lined Notebook', 'Books & Workspace', 549, 'https://images.unsplash.com/photo-1569414030664-99f5b89aff1f?auto=format&fit=max&w=1000&q=84'),
    ('BOOK-602', 'Everyday Writing Pen', 'Books & Workspace', 649, 'https://images.unsplash.com/photo-1687145127344-23c4d742a02b?auto=format&fit=max&w=1000&q=84'),
    ('BOOK-603', 'Weekend Reading Set', 'Books & Workspace', 1299, 'https://images.unsplash.com/photo-1585521607120-182732851afe?auto=format&fit=max&w=1000&q=84')
ON CONFLICT (sku) DO NOTHING;

UPDATE products AS p
SET image_url = seed.image_url
FROM (VALUES
    ('PIT-ELEC-001', 'https://images.unsplash.com/photo-1783890848515-c0dc28b25ef2?auto=format&fit=max&w=1000&q=84'),
    ('PIT-ELEC-002', 'https://images.unsplash.com/photo-1680113727062-8a118574b782?auto=format&fit=max&w=1000&q=84'),
    ('PIT-BAG-001', 'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=max&w=1000&q=84'),
    ('PIT-SPO-001', 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=max&w=1000&q=84'),
    ('PIT-HOME-001', 'https://images.unsplash.com/photo-1678819483347-3faeb1e426c0?auto=format&fit=max&w=1000&q=84'),
    ('PIT-BEAUTY-001', 'https://images.unsplash.com/photo-1774620714979-2c258294fa48?auto=format&fit=max&w=1000&q=84')
) AS seed(sku, image_url)
WHERE p.sku = seed.sku AND p.image_url = '';

INSERT INTO inventory (product_id, available_stock)
SELECT p.id, seed.stock
FROM (VALUES
    ('ELEC-104', 14), ('ELEC-105', 3), ('ELEC-106', 22),
    ('FASH-201', 28), ('FASH-202', 17),
    ('HOME-301', 35), ('HOME-302', 12),
    ('SPORT-401', 18), ('SPORT-402', 2), ('SPORT-403', 25),
    ('CARE-501', 16), ('CARE-502', 30),
    ('BOOK-601', 32), ('BOOK-602', 20), ('BOOK-603', 8)
) AS seed(sku, stock)
JOIN products AS p ON p.sku = seed.sku
ON CONFLICT (product_id) DO NOTHING;

-- Sample authors use reserved email addresses and disabled passwords.
INSERT INTO users (name, email, password_hash, role)
SELECT name, handle || '@catalog-seed.pitor.invalid', '!catalog-sample-disabled!', 'CUSTOMER'
FROM (VALUES
    ('Aditi M.', 'aditi'), ('Arjun S.', 'arjun'), ('Diya R.', 'diya'),
    ('Kabir N.', 'kabir'), ('Meera P.', 'meera'), ('Neha A.', 'neha'),
    ('Rohan D.', 'rohan'), ('Sana K.', 'sana'), ('Tara B.', 'tara'), ('Vikram J.', 'vikram')
) AS authors(name, handle)
ON CONFLICT (email) DO NOTHING;

-- Sample feedback populates the catalog without creating purchase or revenue records.
INSERT INTO product_reviews (product_id, user_id, user_name, rating, comment, created_at, is_sample)
SELECT p.id, u.id, u.name, seed.rating, seed.comment, LOCALTIMESTAMP - seed.days_ago * INTERVAL '1 day', TRUE
FROM (VALUES
    ('PIT-ELEC-001', 'arjun', 5, 'The case fits in my coin pocket and the earbuds reconnect before I leave the lift.', 24),
    ('PIT-ELEC-001', 'neha', 4, 'Podcasts sound clear on my commute. The touch controls took a day or two to get used to.', 61),
    ('PIT-ELEC-002', 'diya', 4, 'The screen is easy to read on a morning walk. I charge it more often when tracking a run.', 19),
    ('PIT-ELEC-002', 'vikram', 4, 'I like getting calendar reminders on my wrist. Setting up the app took longer than expected.', 46),
    ('PIT-BAG-001', 'meera', 5, 'My laptop and lunch box fit without making the bag feel bulky on the train.', 12),
    ('PIT-BAG-001', 'kabir', 5, 'The straps stayed comfortable after a full day out. The front pocket makes keys easy to find.', 39),
    ('PIT-SPO-001', 'rohan', 5, 'Comfortable straight out of the box for my usual three-kilometre route.', 15),
    ('PIT-SPO-001', 'sana', 4, 'The soles feel springy on pavement. I would size up if you wear thick running socks.', 53),
    ('PIT-HOME-001', 'tara', 5, 'Gives me a good pool of light for evening reading without lighting up the whole room.', 27),
    ('PIT-HOME-001', 'arjun', 4, 'Fits on a small desk and feels steady. I needed an extension lead to reach my socket.', 74),
    ('PIT-BEAUTY-001', 'neha', 5, 'The smaller bottles made it easy to try a routine and pack it for a weekend away.', 17),
    ('PIT-BEAUTY-001', 'meera', 4, 'The moisturiser felt comfortable on my skin. I would have liked a larger cleanser.', 44),
    ('ELEC-104', 'kabir', 5, 'The ear cups stay comfortable through two calls in a row, and the case keeps them tidy in my bag.', 9),
    ('ELEC-104', 'sana', 4, 'Voices sound clear and the fit is snug. The padding gets warm on longer commutes.', 32),
    ('ELEC-104', 'vikram', 5, 'I use these for evening playlists. They paired quickly and the controls are easy to find by touch.', 57),
    ('ELEC-105', 'arjun', 4, 'Useful for pushing-to-talk and muting on calls. It took a little experimenting to settle on my layout.', 8),
    ('ELEC-105', 'tara', 5, 'The keys have a satisfying feel, and the little knob is easier than reaching for the keyboard to change volume.', 23),
    ('ELEC-106', 'rohan', 5, 'Fills the kitchen at half volume. Pairing my phone again the next morning was instant.', 11),
    ('ELEC-106', 'diya', 4, 'Well sized for a picnic bag. The bass gets a bit thin when I turn it all the way up.', 35),
    ('FASH-201', 'meera', 5, 'The canvas stands up to groceries, and the handles are long enough to go over a winter jacket.', 7),
    ('FASH-201', 'neha', 5, 'Fits my library books and a water bottle without digging into my shoulder.', 21),
    ('FASH-201', 'tara', 5, 'I folded it into my suitcase and used it every day on the trip. The stitching still looks good.', 42),
    ('FASH-202', 'sana', 4, 'The frame feels light and the hinges are smooth. The bridge sits a little wide on my nose.', 16),
    ('FASH-202', 'kabir', 5, 'A comfortable shape for driving. They stay in place even after an afternoon outside.', 37),
    ('HOME-301', 'aditi', 5, 'The handle is big enough for three fingers and the rim is comfortable to sip from.', 13),
    ('HOME-301', 'vikram', 5, 'I reach for this for my morning chai. The glaze still looks even after repeated washing.', 48),
    ('HOME-302', 'diya', 5, 'The warm scent is noticeable at my desk without taking over the room.', 12),
    ('HOME-302', 'meera', 4, 'Burns evenly when I let the top melt all the way across. The scent is lighter than I expected.', 30),
    ('SPORT-401', 'neha', 5, 'My knees are happier during floor exercises and the mat stays put on tile.', 6),
    ('SPORT-401', 'aditi', 4, 'Enough cushioning for slow yoga. It takes a little space when rolled up so I keep it at home.', 28),
    ('SPORT-401', 'rohan', 5, 'Unrolled flat after the first session and wipes clean with a damp cloth.', 43),
    ('SPORT-402', 'vikram', 5, 'Both handles feel secure during rows, and the flat sides keep them from rolling under the sofa.', 14),
    ('SPORT-402', 'arjun', 4, 'Good for a compact home setup. The handles are fairly thick if you have smaller hands.', 26),
    ('SPORT-403', 'rohan', 5, 'The water was still cold after a long afternoon out, and the cap stayed dry in my backpack.', 5),
    ('SPORT-403', 'sana', 4, 'Easy to grip on a walk. The mouth is a little narrow for the large ice cubes I make at home.', 22),
    ('CARE-501', 'tara', 5, 'A few drops are enough. It layers well under my usual moisturiser and dries without feeling tacky.', 10),
    ('CARE-501', 'diya', 4, 'The texture is light. I sometimes need to squeeze the dropper twice to pick up enough serum.', 29),
    ('CARE-502', 'aditi', 4, 'Spreads easily for my morning walk. I give it a minute to settle before putting on makeup.', 18),
    ('CARE-502', 'neha', 4, 'The tube is convenient to carry. It leaves a slightly shinier finish than I prefer.', 40),
    ('BOOK-601', 'meera', 5, 'The spiral lets it lie flat on my narrow desk, and my everyday pen does not bleed through.', 8),
    ('BOOK-601', 'kabir', 4, 'Great for meeting notes. A couple of pages bent when I shoved it into an already full bag.', 31),
    ('BOOK-602', 'vikram', 4, 'Writes evenly once it gets going. The body has more weight than my usual pen.', 14),
    ('BOOK-602', 'tara', 5, 'The grip is comfortable even after a full page of notes, and the ink dries quickly in my notebook.', 34),
    ('BOOK-603', 'sana', 5, 'A nice mix for a quiet weekend. The books arrived with clean corners and the print was easy on my eyes.', 16),
    ('BOOK-603', 'aditi', 5, 'I split the set with my sister and kept one for my commute. The books are easy to slip into a tote.', 38)
) AS seed(sku, handle, rating, comment, days_ago)
JOIN products AS p ON p.sku = seed.sku
JOIN users AS u ON u.email = seed.handle || '@catalog-seed.pitor.invalid'
    AND u.role = 'CUSTOMER' AND u.password_hash = '!catalog-sample-disabled!'
ON CONFLICT (product_id, user_id) DO NOTHING;
