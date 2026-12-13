// The rating tenths and sample counts match migration 013.
const seededProfiles = new Map([
  ['PIT-AW-01', [48, 51]],
  ['PIT-AW-02', [46, 42]],
  ['PIT-AW-03', [47, 64]],
  ['PIT-AW-04', [43, 19]],
  ['PIT-EC-01', [47, 38]],
  ['PIT-EC-02', [44, 26]],
  ['PIT-EC-03', [42, 16]],
  ['PIT-HL-01', [48, 56]],
  ['PIT-HL-02', [45, 28]],
  ['PIT-HL-03', [46, 34]],
  ['PIT-HL-04', [47, 31]],
  ['PIT-WP-01', [46, 47]],
  ['PIT-WP-02', [44, 23]],
  ['PIT-WP-03', [45, 37]],
  ['PIT-ELEC-001', [45, 58]],
  ['PIT-ELEC-002', [42, 33]],
  ['PIT-BAG-001', [47, 62]],
  ['PIT-SPO-001', [46, 49]],
  ['PIT-HOME-001', [44, 35]],
  ['PIT-BEAUTY-001', [43, 24]],
  ['ELEC-104', [48, 71]],
  ['ELEC-105', [45, 30]],
  ['ELEC-106', [44, 45]],
  ['FASH-201', [49, 83]],
  ['FASH-202', [43, 27]],
  ['HOME-301', [49, 76]],
  ['HOME-302', [46, 39]],
  ['SPORT-401', [47, 59]],
  ['SPORT-402', [42, 22]],
  ['SPORT-403', [45, 43]],
  ['CARE-501', [46, 48]],
  ['CARE-502', [43, 36]],
  ['BOOK-601', [45, 52]],
  ['BOOK-602', [44, 21]],
  ['BOOK-603', [48, 29]],
]);

// Use the previous boutique notes when there are no live sample notes to show.
const sampleNotes = new Map([
  ['PIT-AW-01', "The cotton Oxford weave gives this shirt structure, and the curved hem works tucked in or worn loose."],
  ['PIT-AW-02', "The smooth cotton jersey and straight cut make this tee easy to layer under an open shirt."],
  ['PIT-AW-03', "The ribbed knit gives this sweater texture, and the relaxed shape leaves room for a shirt underneath."],
  ['PIT-AW-04', "The washed cotton has a broken-in finish. The adjustable strap lets you change the fit."],
  ['PIT-EC-01', "A slim billfold with stitched edges and a folded note compartment. Its compact profile suits a front pocket."],
  ['PIT-EC-02', "The flat woven pouch groups small items like pens and charging cables without taking up much room in a tote."],
  ['PIT-EC-03', "The low-profile metal loop keeps everyday keys together and slips easily into a pocket."],
  ['PIT-HL-01', "The rounded rim and warm glaze give the bowl a simple finish for soup, grain bowls, or side dishes."],
  ['PIT-HL-02', "The narrow opening suits a single stem or a small bundle of dried grasses."],
  ['PIT-HL-03', "The shallow raised edge helps group small bowls or hold keys and other pieces on a console."],
  ['PIT-HL-04', "The pair of woven linen napkins has stitched hems and a natural texture that works with everyday tableware."],
  ['PIT-WP-01', "The solid bar fits neatly beside a sink and has a mild botanical scent."],
  ['PIT-WP-02', "The coarse mineral salts come in a wide-mouth glass jar that can be reused."],
  ['PIT-WP-03', "The cotton terry loops give this small hand towel a plush texture, with a neat woven border."],
]);

function sampleProfile(product) {
  const key = product.sku || String(product.id);
  const seeded = seededProfiles.get(key);
  if (seeded) return seeded;

  // Match the API fallback for products without a seeded profile.
  let hash = 0;
  for (const byte of new TextEncoder().encode(key)) hash = (hash * 31 + byte) % 9973;
  return [43 + hash % 6, 18 + Math.floor(hash / 6) % 31];
}

function sampleTotals(product) {
  if (Number.isInteger(product.sample_five_star_count) && product.sample_review_count > 0) {
    return { count: product.sample_review_count, fiveStars: product.sample_five_star_count };
  }
  const [ratingTenths, count] = sampleProfile(product);
  return { count, fiveStars: Math.round((ratingTenths - 40) * count / 10) };
}

export function catalogSampleReviews(product, notes = []) {
  const { count, fiveStars } = sampleTotals(product);
  return Array.from({ length: count }, (_, index) => ({
    id: `sample-${product.sku || product.id}-${index}`,
    user_name: 'Pitor sample',
    rating: Math.floor((index + 1) * fiveStars / count) > Math.floor(index * fiveStars / count) ? 5 : 4,
    comment: notes[index]?.comment || (index === 0 ? sampleNotes.get(product.sku) : '') || '',
    is_sample: true,
  }));
}

export function withCatalogSampleRating(product) {
  const reviewCount = product.review_count ?? product.reviewCount ?? 0;
  if (reviewCount > (product.sample_review_count ?? 0)) return product;

  const { count, fiveStars } = sampleTotals(product);
  const rating = 4 + fiveStars / count;
  return {
    ...product,
    avg_rating: rating,
    rating,
    review_count: count,
    reviewCount: count,
    sample_review_count: count,
    sample_five_star_count: fiveStars,
  };
}

export function formatCatalogRating(rating) {
  return (Math.round(Number(rating ?? 0) * 10) / 10).toFixed(1);
}

export function compareHighestRated(left, right) {
  const displayedRating = (product) => Number(formatCatalogRating(product.avg_rating ?? product.rating));
  const count = (product) => product.review_count ?? product.reviewCount ?? 0;
  return displayedRating(right) - displayedRating(left) || count(right) - count(left);
}
