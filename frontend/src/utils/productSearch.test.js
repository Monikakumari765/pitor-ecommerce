import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogPreview } from '../data/catalogPreview.js';
import { productMatchesSearch } from './productSearch.js';

test('finds the existing sneakers by the name shoppers use', () => {
  const shoes = catalogPreview.find(({ sku }) => sku === 'PIT-SPO-001');
  for (const product of [shoes, { ...shoes, id: 42, preview: false }]) {
    for (const query of ['Nike shoes', 'NIKE   running shoes', 'shoes nike', 'PIT-SPO-001']) {
      assert.equal(productMatchesSearch(product, query), true, query);
    }
    assert.equal(productMatchesSearch(product, 'Nike socks'), false);
    assert.equal(product.name, 'Running Sneakers');
  }
  assert.deepEqual(catalogPreview.filter((product) => productMatchesSearch(product, 'Nike shoes')).map(({ sku }) => sku), ['PIT-SPO-001']);
});

test('finds the ceramic mug by cup and combines product fields', () => {
  const mug = catalogPreview.find(({ sku }) => sku === 'HOME-301');
  assert.equal(productMatchesSearch(mug, 'coffee cup'), true);
  assert.equal(productMatchesSearch(mug, 'ceramic cup home'), true);
  assert.equal(productMatchesSearch(mug, 'ceramic cup leather'), false);
  assert.equal(productMatchesSearch(mug, ''), true);
});
