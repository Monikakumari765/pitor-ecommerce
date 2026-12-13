import { productSpecs } from '../utils/productSpecs.js';

// Snapshot of the seeded catalog for browsing while the catalog API connects.
// Use live API products for inventory, reviews, and purchases.
const existingProducts = [
  {"sku": "PIT-ELEC-001", "name": "Wireless Earbuds Pro", "category": "Electronics", "price": 79.99, "image_url": "https://images.unsplash.com/photo-1783890848515-c0dc28b25ef2?auto=format&fit=max&w=1000&q=84", "available_stock": 24},
  {"sku": "PIT-ELEC-002", "name": "Smart Watch Series X", "category": "Electronics", "price": 129.99, "image_url": "https://images.unsplash.com/photo-1680113727062-8a118574b782?auto=format&fit=max&w=1000&q=84", "available_stock": 15},
  {"sku": "PIT-BAG-001", "name": "Laptop Travel Backpack", "category": "Fashion", "price": 64.5, "image_url": "https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=max&w=1000&q=84", "available_stock": 18},
  {"sku": "PIT-SPO-001", "name": "Running Sneakers", "category": "Sports & Outdoors", "price": 89.0, "image_url": "https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=max&w=1000&q=84", "available_stock": 30},
  {"sku": "PIT-HOME-001", "name": "Minimalist Desk Lamp", "category": "Home & Living", "price": 42.0, "image_url": "https://images.unsplash.com/photo-1678819483347-3faeb1e426c0?auto=format&fit=max&w=1000&q=84", "available_stock": 12},
  {"sku": "PIT-BEAUTY-001", "name": "Hydrating Skincare Kit", "category": "Beauty & Personal Care", "price": 45.99, "image_url": "https://images.unsplash.com/photo-1774620714979-2c258294fa48?auto=format&fit=max&w=1000&q=84", "available_stock": 20},
  {"sku": "ELEC-104", "name": "Studio Wireless Headphones", "category": "Electronics", "price": 3999.0, "image_url": "https://images.unsplash.com/photo-1789335961687-09d865beebec?auto=format&fit=max&w=1000&q=84", "available_stock": 14},
  {"sku": "ELEC-105", "name": "Compact Mechanical Shortcut Keypad", "category": "Electronics", "price": 1799.0, "image_url": "https://images.unsplash.com/photo-1781005675314-5fb056505db2?auto=format&fit=max&w=1000&q=84", "available_stock": 3},
  {"sku": "ELEC-106", "name": "Pocket Bluetooth Speaker", "category": "Electronics", "price": 2299.0, "image_url": "https://images.unsplash.com/photo-1732229033839-c76b4071c449?auto=format&fit=max&w=1000&q=84", "available_stock": 22},
  {"sku": "FASH-201", "name": "Weekender Canvas Tote", "category": "Fashion", "price": 749.0, "image_url": "https://images.unsplash.com/photo-1772890753143-24991d807710?auto=format&fit=max&w=1000&q=84", "available_stock": 28},
  {"sku": "FASH-202", "name": "Classic Square Sunglasses", "category": "Fashion", "price": 1199.0, "image_url": "https://images.unsplash.com/photo-1588768897961-332c50c55d18?auto=format&fit=max&w=1000&q=84", "available_stock": 17},
  {"sku": "HOME-301", "name": "Everyday Ceramic Mug", "category": "Home & Living", "price": 449.0, "image_url": "https://images.unsplash.com/photo-1615174111727-b165bfe654a3?auto=format&fit=max&w=1000&q=84", "available_stock": 35},
  {"sku": "HOME-302", "name": "Warm Amber Jar Candle", "category": "Home & Living", "price": 899.0, "image_url": "https://images.unsplash.com/photo-1760804876380-9a98aabb8ed4?auto=format&fit=max&w=1000&q=84", "available_stock": 12},
  {"sku": "SPORT-401", "name": "Cushioned Yoga Mat", "category": "Sports & Outdoors", "price": 1499.0, "image_url": "https://images.unsplash.com/photo-1767605545968-a102fc151b08?auto=format&fit=max&w=1000&q=84", "available_stock": 18},
  {"sku": "SPORT-402", "name": "Grip Dumbbell Pair", "category": "Sports & Outdoors", "price": 2499.0, "image_url": "https://images.unsplash.com/photo-1638536534782-6c7cf0802d1b?auto=format&fit=max&w=1000&q=84", "available_stock": 2},
  {"sku": "SPORT-403", "name": "Trail Steel Vacuum Bottle", "category": "Sports & Outdoors", "price": 999.0, "image_url": "https://images.unsplash.com/photo-1730703136456-8bffc44d835c?auto=format&fit=max&w=1000&q=84", "available_stock": 25},
  {"sku": "CARE-501", "name": "Daily Face Serum", "category": "Beauty & Personal Care", "price": 799.0, "image_url": "https://images.unsplash.com/photo-1793539267230-fb7484cb5806?auto=format&fit=max&w=1000&q=84", "available_stock": 16},
  {"sku": "CARE-502", "name": "Everyday Sunscreen", "category": "Beauty & Personal Care", "price": 699.0, "image_url": "https://images.unsplash.com/photo-1738721797050-f4f1fb63acd7?auto=format&fit=max&w=1000&q=84", "available_stock": 30},
  {"sku": "BOOK-601", "name": "Spiral Lined Notebook", "category": "Books & Workspace", "price": 549.0, "image_url": "https://images.unsplash.com/photo-1569414030664-99f5b89aff1f?auto=format&fit=max&w=1000&q=84", "available_stock": 32},
  {"sku": "BOOK-602", "name": "Everyday Writing Pen", "category": "Books & Workspace", "price": 649.0, "image_url": "https://images.unsplash.com/photo-1687145127344-23c4d742a02b?auto=format&fit=max&w=1000&q=84", "available_stock": 20},
  {"sku": "BOOK-603", "name": "Weekend Reading Set", "category": "Books & Workspace", "price": 1299.0, "image_url": "https://images.unsplash.com/photo-1585521607120-182732851afe?auto=format&fit=max&w=1000&q=84", "available_stock": 8},
];

const boutiqueProducts = [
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
];

// Editorial details and labeled sample review totals mirror the backend seed migrations.
const legacyEditorial = {
  'PIT-ELEC-001': {
    description: "Pocket-sized wireless earbuds for calls, playlists, and the daily commute.",
    specs: ["Connection: Wireless", "Storage: Charging case"],
    avg_rating: 5,
    review_count: 2,
  },
  'PIT-ELEC-002': {
    description: "A wrist-worn companion for morning walks and keeping up with notifications.",
    specs: ["Display: Watch face", "Feature: Wrist notifications"],
    avg_rating: 5,
    review_count: 2,
  },
  'PIT-BAG-001': {
    description: "A travel backpack with room for a laptop and the things you carry to work.",
    specs: ["Storage: Laptop compartment", "Access: Front pocket"],
    avg_rating: 5,
    review_count: 2,
  },
  'PIT-SPO-001': {
    description: "Light on the foot, these sneakers are made for regular runs and walks.",
    specs: ["Style: Running sneaker", "Sole: Cushioned"],
    avg_rating: 5,
    review_count: 2,
  },
  'PIT-HOME-001': {
    description: "A compact lamp that gives a reading nook or small desk its own pool of light.",
    specs: ["Format: Desk lamp", "Use: Task lighting"],
    avg_rating: 5,
    review_count: 2,
  },
  'PIT-BEAUTY-001': {
    description: "A skincare set in compact bottles for building a routine or packing a weekend bag.",
    specs: ["Format: Skincare kit", "Packaging: Compact bottles"],
    avg_rating: 5,
    review_count: 2,
  },
  'ELEC-104': {
    description: "Over-ear headphones for evening playlists, calls, and unhurried listening.",
    specs: ["Fit: Over-ear", "Connection: Wireless"],
    avg_rating: 14 / 3,
    review_count: 3,
  },
  'ELEC-105': {
    description: "A small mechanical keypad that keeps everyday shortcuts close at hand.",
    specs: ["Keys: Mechanical", "Control: Rotary knob"],
    avg_rating: 5,
    review_count: 2,
  },
  'ELEC-106': {
    description: "A compact Bluetooth speaker to move from the kitchen counter to the picnic bag.",
    specs: ["Connection: Bluetooth", "Format: Portable speaker"],
    avg_rating: 5,
    review_count: 2,
  },
  'FASH-201': {
    description: "A foldable canvas tote for library trips, groceries, and weekend packing.",
    specs: ["Material: Canvas", "Carry: Shoulder handles"],
    avg_rating: 5,
    review_count: 3,
  },
  'FASH-202': {
    description: "Square sunglasses with a classic profile for bright afternoons outdoors.",
    specs: ["Frame: Square silhouette", "Construction: Hinged arms"],
    avg_rating: 5,
    review_count: 2,
  },
  'HOME-301': {
    description: "A glazed ceramic mug with an easy-grip handle for morning chai or coffee.",
    specs: ["Material: Ceramic", "Finish: Glazed"],
    avg_rating: 5,
    review_count: 2,
  },
  'HOME-302': {
    description: "A warm amber-scented candle in a jar for a bedside table or quiet reading corner.",
    specs: ["Scent: Warm amber", "Vessel: Jar"],
    avg_rating: 5,
    review_count: 2,
  },
  'SPORT-401': {
    description: "A cushioned mat for slow yoga, stretching, and everyday floor exercises.",
    specs: ["Surface: Cushioned", "Storage: Roll-up"],
    avg_rating: 14 / 3,
    review_count: 3,
  },
  'SPORT-402': {
    description: "A pair of dumbbells with grip handles for compact home workouts.",
    specs: ["Set: Two dumbbells", "Shape: Flat-sided"],
    avg_rating: 5,
    review_count: 2,
  },
  'SPORT-403': {
    description: "A steel vacuum bottle sized for commutes, walks, and a backpack bottle pocket.",
    specs: ["Material: Steel", "Insulation: Vacuum"],
    avg_rating: 5,
    review_count: 2,
  },
  'CARE-501': {
    description: "A lightweight daily face serum in a dropper bottle for layering under moisturiser.",
    specs: ["Format: Face serum", "Applicator: Dropper"],
    avg_rating: 5,
    review_count: 2,
  },
  'CARE-502': {
    description: "A daily sunscreen in a portable tube for your morning routine.",
    specs: ["Format: Sunscreen", "Packaging: Tube"],
    avg_rating: 5,
    review_count: 2,
  },
  'BOOK-601': {
    description: "A lined notebook with a spiral binding that lies flat on a desk.",
    specs: ["Binding: Spiral", "Pages: Ruled"],
    avg_rating: 5,
    review_count: 2,
  },
  'BOOK-602': {
    description: "An everyday pen for notes, lists, and a few pages of handwriting.",
    specs: ["Format: Writing pen", "Use: Everyday handwriting"],
    avg_rating: 5,
    review_count: 2,
  },
  'BOOK-603': {
    description: "A selection of books for a quiet weekend or the daily commute.",
    specs: ["Format: Book set", "Use: Leisure reading"],
    avg_rating: 5,
    review_count: 2,
  },
};

export const catalogPreview = [...boutiqueProducts, ...existingProducts].map((product, index) => {
  const listing = {
    original_price: null,
    description: '',
    care_notes: '',
    tags: [],
    brand: 'Pitor Studio',
    // Boutique seed products each have a labeled sample rating.
    avg_rating: index < boutiqueProducts.length ? 5 : 0,
    review_count: index < boutiqueProducts.length ? 1 : 0,
    ...product,
    ...legacyEditorial[product.sku],
  };

  return {
    ...listing,
    specs: productSpecs(listing),
    stock: listing.available_stock,
    rating: listing.avg_rating,
    reviewCount: listing.review_count,
    sample_review_count: listing.review_count,
    seed_order: index < boutiqueProducts.length ? existingProducts.length + index + 1 : index - boutiqueProducts.length + 1,
    id: product.sku,
    preview: true,
  };
});
