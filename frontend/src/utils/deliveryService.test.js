import assert from 'node:assert/strict';
import test from 'node:test';
import { checkDelivery, getShippingFee } from './deliveryService.js';

test('calculates delivery fees at the ₹499 merchandise subtotal threshold', () => {
  for (const [subtotal, fee] of [[0, 0], [0.01, 49], [498.99, 49], [499, 0], [499.01, 0]]) {
    assert.equal(getShippingFee(subtotal), fee, `subtotal ${subtotal}`);
  }
});

test('delivers nationwide and assigns tiers using the first postal office', async (t) => {
  const lookups = [
    { districts: [' Indore ', 'PATNA'], badge: 'Express Hub', eta: 'Express Delivery in 1–2 days', headerLabel: 'Delivery in 1–2 days' },
    {
      districts: ['New Delhi', 'Central Delhi', 'South Delhi', 'Mumbai', 'Mumbai Suburban', 'Bengaluru', 'Bangalore', 'Hyderabad', 'Kolkata', 'pUnE', 'Chennai'],
      badge: 'Fast Delivery', eta: 'Fast Delivery in 2–3 days', headerLabel: 'Delivery in 2–3 days',
    },
    { districts: ['Bhopal', 'Bangalore Rural', 'Gangtok'], badge: 'Standard Delivery', eta: 'Standard Delivery in 4–6 business days', headerLabel: 'Delivery in 4–6 days' },
  ];

  for (const { districts, badge, eta, headerLabel } of lookups) {
    for (const district of districts) {
      await t.test(district.trim(), async (subtest) => {
        subtest.mock.method(globalThis, 'fetch', async (url) => {
          assert.equal(url, 'https://api.postalpincode.in/pincode/560001');
          return Response.json([{
            Status: 'Success',
            PostOffice: [{ District: district, State: 'Karnataka' }, { District: 'Patna', State: 'Bihar' }],
          }]);
        });
        const result = await checkDelivery('560001');
        assert.equal(result.available, true);
        assert.equal(result.pincode, '560001');
        assert.equal(result.district, district.trim());
        assert.equal(result.state, 'Karnataka');
        assert.equal(result.badge, badge);
        assert.equal(result.eta, eta);
        assert.equal(result.headerLabel, headerLabel);
        assert.equal(result.codAvailable, true);
      });
    }
  }
});

test('distinguishes malformed, unknown, and temporarily unverifiable pincodes', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json([{ Status: 'Error', PostOffice: null }]));
  assert.deepEqual(await checkDelivery('012345'), { available: false, message: 'Please enter a valid 6-digit Indian pincode.' });
  assert.equal(fetch.mock.callCount(), 0);
  assert.deepEqual(await checkDelivery('999999'), { available: false, message: 'Delivery is unavailable for this pincode.' });

  const retry = { available: false, retryable: true, message: 'Unable to verify pincode right now. Please try again.' };
  fetch.mock.mockImplementationOnce(async () => Response.json([{ Status: 'Success', PostOffice: [] }]));
  assert.deepEqual(await checkDelivery('560001'), retry);
  fetch.mock.mockImplementationOnce(async () => new Response('', { status: 503 }));
  assert.deepEqual(await checkDelivery('560001'), retry);
  fetch.mock.mockImplementationOnce(async () => { throw new TypeError('Network unavailable'); });
  assert.deepEqual(await checkDelivery('560001'), retry);
});
