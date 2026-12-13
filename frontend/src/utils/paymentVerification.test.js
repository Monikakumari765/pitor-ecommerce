import assert from 'node:assert/strict';
import test from 'node:test';
import { retryPaymentVerification } from './paymentVerification.js';

test('retries pending capture and temporary provider failures on the same verification', async () => {
  const attempts = [
    { status: 409, data: { code: 'PAYMENT_CAPTURE_PENDING' } },
    { status: 502 },
  ];
  const delays = [];
  const result = await retryPaymentVerification(async () => {
    if (attempts.length) throw Object.assign(new Error('Verification unavailable'), { response: attempts.shift() });
    return { order_status: 'PAID' };
  }, async (delay) => { delays.push(delay); });

  assert.deepEqual(delays, [1000, 2500]);
  assert.equal(result.order_status, 'PAID');
});

test('does not retry an invalid signature or a mismatched order', async () => {
  for (const status of [401, 409]) {
    const error = Object.assign(new Error('Invalid payment verification'), { response: { status } });
    let calls = 0;
    await assert.rejects(retryPaymentVerification(async () => {
      calls++;
      throw error;
    }, async () => {}), (actual) => actual === error);
    assert.equal(calls, 1);
  }
});

test('bounds retries when capture stays pending on an older API', async () => {
  const error = Object.assign(new Error('Capture pending'), {
    response: { status: 409, data: { error: 'Razorpay is still confirming your payment. Retry verification.' } },
  });
  let calls = 0;
  await assert.rejects(retryPaymentVerification(async () => {
    calls++;
    throw error;
  }, async () => {}), (actual) => actual === error);
  assert.equal(calls, 3);
});
