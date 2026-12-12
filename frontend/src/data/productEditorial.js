const highlightsBySku = {
  'PIT-ELEC-001': ['Wireless listening', 'In-ear format', 'Compact earbuds for daily carry'],
  'PIT-ELEC-002': ['Wrist-worn design', 'Smartwatch format', 'Screen accessible at a glance'],
  'PIT-BAG-001': ['Laptop carry', 'Backpack format for hands-free travel', 'Designed around everyday transport'],
  'PIT-SPO-001': ['Running-focused shoe', 'Pair format', 'Designed for active wear'],
  'PIT-HOME-001': ['Minimalist profile', 'Desk-top format', 'Task lighting for a workspace'],
  'PIT-BEAUTY-001': ['Hydration-focused skincare', 'Kit format', 'Routine-oriented selection'],
  'ELEC-104': ['Wireless listening', 'Headphone format', 'Studio-inspired styling'],
  'ELEC-105': ['Mechanical keys', 'Compact keypad layout', 'Dedicated shortcut format'],
  'ELEC-106': ['Bluetooth connectivity', 'Pocket-size format', 'Portable speaker design'],
  'FASH-201': ['Canvas construction', 'Tote format', 'Designed for weekend carry'],
  'FASH-202': ['Square frame shape', 'Classic styling', 'Sunglasses for daytime wear'],
  'HOME-301': ['Ceramic body', 'Mug format', 'Made for everyday drink service'],
  'HOME-302': ['Warm amber scent profile', 'Jar format', 'Designed to scent an indoor space'],
  'SPORT-401': ['Cushioned surface', 'Yoga mat format', 'Designed for floor practice'],
  'SPORT-402': ['Grip-focused handles', 'Matching dumbbell pair', 'Made for resistance training'],
  'SPORT-403': ['Steel construction', 'Vacuum-insulated bottle', 'Designed for trail carry'],
  'CARE-501': ['Facial serum format', 'Daily-use positioning', 'Designed as a skincare step'],
  'CARE-502': ['Sunscreen format', 'Positioned for everyday use', 'Follow the label for application details'],
  'BOOK-601': ['Spiral binding', 'Lined pages', 'Format suited to everyday notes'],
  'BOOK-602': ['Pen format', 'Designed for everyday writing', 'Fits a desk or stationery kit'],
  'BOOK-603': ['Reading set format', 'Weekend reading theme', 'Grouped for a reading session'],
};

const careByCategory = {
  Electronics: 'Use a soft, dry cloth and keep ports clear. Follow the included instructions for charging and storage.',
  Fashion: 'Check the care label before cleaning. Store dry, away from direct sunlight.',
  'Home & Living': 'Follow the item’s cleaning and use instructions. Check the label before using heat, water, or solvents.',
  'Sports & Outdoors': 'Wipe down after use as the label directs. Let the item dry before storing it.',
  'Beauty & Personal Care': 'Close the packaging after use. Follow the storage directions and use-by guidance on the label.',
  'Books & Workspace': 'Keep away from water and direct sun. Store in a dry place between uses.',
};

const careBySku = {
  'HOME-302': 'Trim the wick as the label directs. Burn on a level, heat-resistant surface and never leave the candle unattended.',
  'HOME-301': 'Wash gently and check the label before using a microwave or dishwasher. Avoid sudden temperature changes.',
  'SPORT-403': 'Rinse after each use and let the bottle dry with the lid off. Check the care label before dishwashing.',
  'FASH-202': 'Use a clean microfiber cloth on the lenses and store the glasses in a case between uses.',
};

export function productEditorial(product) {
  return {
    highlights: (product.tags?.length ? product.tags : highlightsBySku[product.sku]) ?? [
      `Selected for ${product.category.toLowerCase()}`,
      'Check the product label for material details',
      'Review the supplied instructions before first use',
    ],
    care: product.care_notes || careBySku[product.sku] || careByCategory[product.category] || 'Follow the care instructions supplied with the product and store it dry.',
  };
}
