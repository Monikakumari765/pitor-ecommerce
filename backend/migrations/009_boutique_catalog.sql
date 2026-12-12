ALTER TABLE products
    ADD COLUMN IF NOT EXISTS original_price NUMERIC(10, 2) CHECK (original_price >= 0),
    ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS care_notes TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}';

WITH catalog AS (
    SELECT *
    FROM jsonb_to_recordset($catalog$
[
  {
    "sku": "PIT-AW-01",
    "name": "Ivory Cotton Oxford Shirt",
    "category": "Apparel & Wardrobe",
    "price": 1299,
    "original_price": 1599,
    "image_url": "https://images.unsplash.com/photo-1603252109303-2751441dd157?fit=max&w=1000&h=1200&fm=webp&q=74",
    "description": "A softly structured ivory shirt that works tucked into tailored trousers or worn open over a tee. The button-down collar and curved hem give it a clean, relaxed finish.",
    "tags": [
      "Cotton Oxford weave",
      "Button-down collar",
      "Curved hem"
    ],
    "care_notes": "Wash cool with like colours. Hang dry and press lightly while damp.",
    "available_stock": 22
  },
  {
    "sku": "PIT-AW-02",
    "name": "Chalk Cotton Crewneck Tee",
    "category": "Apparel & Wardrobe",
    "price": 449,
    "original_price": 549,
    "image_url": "https://images.unsplash.com/photo-1722310752951-4d459d28c678?fit=max&w=1000&h=1200&fm=webp&q=74",
    "description": "A clean white crewneck with an easy, straight cut. The smooth cotton jersey is substantial enough to wear on its own and soft enough to layer.",
    "tags": [
      "Cotton jersey",
      "Ribbed crewneck",
      "Straight hem"
    ],
    "care_notes": "Wash inside out on a cool cycle. Reshape while damp and line dry.",
    "available_stock": 36
  },
  {
    "sku": "PIT-AW-03",
    "name": "Oat Rib-Knit Sweater",
    "category": "Apparel & Wardrobe",
    "price": 1899,
    "original_price": 2299,
    "image_url": "https://images.unsplash.com/photo-1588601081900-d38db461be8d?fit=max&w=1000&h=1200&fm=webp&q=74",
    "description": "An oatmeal knit with a relaxed silhouette and a tactile ribbed finish. It layers easily over a shirt and folds down neatly for travel.",
    "tags": [
      "Cotton-blend knit",
      "Ribbed cuffs and hem",
      "Relaxed fit"
    ],
    "care_notes": "Hand wash cold with mild detergent. Lay flat to dry and store folded.",
    "available_stock": 14
  },
  {
    "sku": "PIT-AW-04",
    "name": "Washed Cotton Field Cap",
    "category": "Apparel & Wardrobe",
    "price": 699,
    "original_price": 849,
    "image_url": "https://images.unsplash.com/photo-1720534490358-bc2ad29d51d5?fit=max&w=1000&h=1200&fm=webp&q=74",
    "description": "An easy six-panel cap with a curved visor and a broken-in cotton feel. The adjustable back makes it a practical companion for errands and walks.",
    "tags": [
      "Washed cotton twill",
      "Curved visor",
      "Adjustable back strap"
    ],
    "care_notes": "Spot clean with a damp cloth. Air dry out of direct sun.",
    "available_stock": 27
  },
  {
    "sku": "PIT-EC-01",
    "name": "Chestnut Leather Billfold",
    "category": "Everyday Carry & Accessories",
    "price": 899,
    "original_price": 1199,
    "image_url": "https://images.unsplash.com/photo-1697551894947-25fba13585e6?fit=max&w=1000&h=1200&fm=webp&q=74",
    "description": "A slim chestnut fold for the cards and notes you reach for every day. Smooth edges and compact proportions keep it comfortable in a front pocket.",
    "tags": [
      "Leather exterior",
      "Stitched edges",
      "Folded note compartment"
    ],
    "care_notes": "Wipe with a dry cloth. Keep away from water and let air dry if damp.",
    "available_stock": 18
  },
  {
    "sku": "PIT-EC-02",
    "name": "Utility Zip Pouch",
    "category": "Everyday Carry & Accessories",
    "price": 349,
    "original_price": 449,
    "image_url": "https://images.unsplash.com/photo-1606936636140-0e30af00ba7f?fit=max&w=960&h=960&fm=webp&q=62",
    "description": "A colourful zip case for charging cables, pens, and small essentials. The compact shape slips into a tote without taking over the main compartment.",
    "tags": [
      "Woven fabric shell",
      "Zip closure",
      "Compact flat profile"
    ],
    "care_notes": "Empty and spot clean with mild soap. Air dry with the zip open.",
    "available_stock": 32
  },
  {
    "sku": "PIT-EC-03",
    "name": "Split-Ring Key Loop",
    "category": "Everyday Carry & Accessories",
    "price": 299,
    "original_price": 399,
    "image_url": "https://images.unsplash.com/photo-1643804926339-e94f0a655185?fit=max&w=1000&h=1200&fm=webp&q=74",
    "description": "A compact metal key ring for keeping house and office keys together. The split-ring closure holds standard keys without adding a bulky clip.",
    "tags": [
      "Metal split ring",
      "Low-profile hardware",
      "Keys pictured for scale"
    ],
    "care_notes": "Wipe dry after exposure to moisture. Avoid abrasive cleaners.",
    "available_stock": 40
  },
  {
    "sku": "PIT-HL-01",
    "name": "Earth Glaze Stoneware Bowl",
    "category": "Home & Living",
    "price": 699,
    "original_price": 849,
    "image_url": "https://images.unsplash.com/photo-1528404263917-f2bbc8593304?fit=max&w=1000&h=1200&fm=webp&q=74",
    "description": "A warm brown bowl with a rounded profile and a quietly textured glaze. Its generous shape works for grain bowls, soup, or a side dish at the table.",
    "tags": [
      "Glazed stoneware",
      "Rounded rim",
      "Tonal glaze variation"
    ],
    "care_notes": "Hand wash with a soft sponge. Avoid sudden changes in temperature.",
    "available_stock": 24
  },
  {
    "sku": "PIT-HL-02",
    "name": "Chalk Ceramic Stem Vase",
    "category": "Home & Living",
    "price": 899,
    "original_price": 1099,
    "image_url": "https://images.unsplash.com/photo-1580485978320-cc2bc7dcf569?fit=max&w=1000&h=1200&fm=webp&q=74",
    "description": "A small white vase for a single stem or a loose clutch of dried grasses. Its restrained shape sits comfortably on a shelf, bedside table, or desk.",
    "tags": [
      "Ceramic body",
      "Narrow opening",
      "Soft white finish"
    ],
    "care_notes": "Wipe the exterior with a soft cloth. Rinse the inside by hand and dry upright.",
    "available_stock": 16
  },
  {
    "sku": "PIT-HL-03",
    "name": "Oval Wood Serving Tray",
    "category": "Home & Living",
    "price": 1299,
    "original_price": 1599,
    "image_url": "https://images.unsplash.com/photo-1784901393087-988ae280ea4c?fit=max&w=1000&h=1200&fm=webp&q=74",
    "description": "A long oval wooden tray with a raised edge and visible grain. Use it to carry small bowls to the table or gather everyday objects on a console.",
    "tags": [
      "Natural wood grain",
      "Softly raised rim",
      "Oval profile"
    ],
    "care_notes": "Wipe with a damp cloth and dry promptly. Avoid soaking or dishwashing.",
    "available_stock": 15
  },
  {
    "sku": "PIT-HL-04",
    "name": "Natural Linen Napkin Pair",
    "category": "Home & Living",
    "price": 449,
    "original_price": 599,
    "image_url": "https://images.unsplash.com/photo-1770731206301-43a9683f3438?fit=max&w=1000&h=1200&fm=webp&q=74",
    "description": "Two textured linen napkins with neatly stitched hems. Their natural finish works with everyday crockery and softens with repeated washing.",
    "tags": [
      "Woven linen",
      "Stitched hems",
      "Set of two"
    ],
    "care_notes": "Machine wash cool with like colours. Line dry and press lightly if desired.",
    "available_stock": 30
  },
  {
    "sku": "PIT-WP-01",
    "name": "Everyday Botanical Soap Bar",
    "category": "Wellness & Personal Care",
    "price": 299,
    "original_price": 349,
    "image_url": "https://images.unsplash.com/photo-1650189608237-db034f45e552?fit=max&w=1000&h=1200&fm=webp&q=74",
    "description": "A simple solid cleansing bar for the sink or shower. Its understated botanical scent and compact shape suit an everyday routine.",
    "tags": [
      "Solid bar format",
      "Mild botanical scent",
      "Compact rectangular shape"
    ],
    "care_notes": "Let the bar drain between uses. Follow the ingredient and use information on the label.",
    "available_stock": 45
  },
  {
    "sku": "PIT-WP-02",
    "name": "Mineral Bath Soak",
    "category": "Wellness & Personal Care",
    "price": 349,
    "original_price": 449,
    "image_url": "https://images.unsplash.com/photo-1663181596822-2c39582a9053?fit=max&w=1000&h=1200&fm=webp&q=74",
    "description": "Coarse bath salts packed in a compact glass jar for a quiet evening soak. The wide opening makes it easy to portion and close between baths.",
    "tags": [
      "Coarse mineral salts",
      "Reusable glass jar",
      "Wide-mouth opening"
    ],
    "care_notes": "Keep the jar closed and dry between uses. Follow the application and storage directions on the label.",
    "available_stock": 34
  },
  {
    "sku": "PIT-WP-03",
    "name": "Ivory Cotton Hand Towel",
    "category": "Wellness & Personal Care",
    "price": 449,
    "original_price": 599,
    "image_url": "https://images.unsplash.com/photo-1760722974657-f64bce2f9cc5?fit=max&w=1000&h=1200&fm=webp&q=74",
    "description": "A plush ivory hand towel for the bathroom or guest basket. Soft cotton loops and a neat woven border keep the finish simple and tactile.",
    "tags": [
      "Cotton terry loops",
      "Woven border",
      "Hand towel size"
    ],
    "care_notes": "Wash before first use, then wash with similar colours. Skip fabric softener to preserve absorbency.",
    "available_stock": 28
  }
]
$catalog$::jsonb) AS item(
        sku TEXT, name TEXT, category TEXT, price NUMERIC, original_price NUMERIC,
        image_url TEXT, description TEXT, tags TEXT[], care_notes TEXT, available_stock INT
    )
), seeded AS (
    INSERT INTO products (sku, name, category, price, original_price, image_url, description, tags, care_notes)
    SELECT sku, name, category, price, original_price, image_url, description, tags, care_notes
    FROM catalog
    ON CONFLICT (sku) DO NOTHING
    RETURNING id, sku
)
INSERT INTO inventory (product_id, available_stock)
SELECT products_to_stock.id, catalog.available_stock
FROM (
    SELECT id, sku FROM seeded
    UNION ALL
    SELECT p.id, p.sku FROM products AS p JOIN catalog AS c ON c.sku = p.sku
) AS products_to_stock
JOIN catalog ON catalog.sku = products_to_stock.sku
ON CONFLICT (product_id) DO NOTHING;
