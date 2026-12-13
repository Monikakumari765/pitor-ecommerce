// These labeled sample notes mirror migration 012 for storefronts using an older API.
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

export function catalogSampleReview(sku) {
  const comment = sampleNotes.get(sku);
  return comment ? { id: `sample-${sku}`, user_name: 'Pitor sample', rating: 5, comment, is_sample: true } : null;
}

export function withCatalogSampleRating(product) {
  const sample = catalogSampleReview(product.sku);
  if (!sample || (product.review_count ?? product.reviewCount ?? 0) > 0) return product;

  return {
    ...product,
    avg_rating: sample.rating,
    rating: sample.rating,
    review_count: 1,
    reviewCount: 1,
    sample_review_count: 1,
  };
}
