import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogPreview } from './catalogPreview.js';
import { catalogSampleReviews, compareHighestRated, formatCatalogRating, withCatalogSampleRating } from './catalogSampleReviews.js';

test('every seeded product has a matching labeled sample review distribution', () => {
  const ratings = [];
  for (const product of catalogPreview) {
    const reviews = catalogSampleReviews(product);
    const rating = reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length;
    assert.equal(reviews.length, product.review_count);
    assert.equal(formatCatalogRating(rating), formatCatalogRating(product.avg_rating));
    assert.deepEqual(new Set(reviews.map((review) => review.rating)), new Set([4, 5]));
    assert(reviews.every((review) => review.is_sample));
    ratings.push(Number(formatCatalogRating(rating)));
  }
  assert.equal(Math.min(...ratings), 4.2);
  assert.equal(Math.max(...ratings), 4.9);
  assert.equal(ratings.filter((rating) => rating === 4.9).length, 2);
});

test('generates stable fallbacks while keeping verified customer ratings', () => {
  const listing = { sku: 'NEW-ARRIVAL', review_count: 0 };
  const fallback = withCatalogSampleRating(listing);
  assert.deepEqual(withCatalogSampleRating({ ...listing, id: 999 }), { ...fallback, id: 999 });
  assert(Number(formatCatalogRating(fallback.avg_rating)) >= 4.3);
  assert(Number(formatCatalogRating(fallback.avg_rating)) <= 4.9);
  const reviewed = { ...listing, review_count: 1, avg_rating: 3 };
  assert.equal(withCatalogSampleRating(reviewed), reviewed);
});

test('breaks ties in the displayed rating by review count', () => {
  const products = [
    { id: 1, avg_rating: 4.62, review_count: 16 },
    { id: 2, avg_rating: 4.59, review_count: 42 },
    { id: 3, avg_rating: 4.8, review_count: 20 },
  ];
  assert.deepEqual(products.sort(compareHighestRated).map(({ id }) => id), [3, 2, 1]);
});
