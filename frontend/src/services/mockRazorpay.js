import { createOrder, requestMockOrder } from './api';
import { recordCheckoutOrder, saveCheckoutOrder } from '../utils/checkoutOrders';

const paymentMethods = new Set(['upi', 'card', 'netbanking']);

// Razorpay amounts are in paise.
export function createMockOrder({ amount, currency = 'INR', customer, items, address, accountScope }) {
  if (!Number.isSafeInteger(amount) || amount < 0 || currency !== 'INR') {
    throw new Error('Invalid mock order amount.');
  }

  const suffix = crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8, '0').toUpperCase();
  const registrationDetails = { razorpay_order_id: `order_Pitor${Date.now()}_${suffix}`, amount, currency };
  const registration = requestMockOrder(registrationDetails, accountScope).catch(() => null);

  return { ...registrationDetails, customer, items, address, mode: 'mock', registration, accountScope };
}

async function syncMockPayment(order, gateway, orderPayload) {
  try {
    const registration = await gateway.registration;
    if (
      registration?.mode !== 'mock' ||
      !registration.registration ||
      registration.razorpay_order_id !== order.razorpay_order_id ||
      registration.amount !== gateway.amount ||
      registration.currency !== gateway.currency
    ) return;

    const remote = await createOrder({
      ...orderPayload,
      payment_method: order.payment_method,
      mock_payment: {
        razorpay_order_id: order.razorpay_order_id,
        razorpay_payment_id: order.razorpay_payment_id,
        amount: gateway.amount,
        currency: gateway.currency,
        registration: registration.registration,
      },
    }, order.id, { accountScope: gateway.accountScope });
    if (remote?.id != null && remote.razorpay_order_id === order.razorpay_order_id &&
        remote.razorpay_payment_id === order.razorpay_payment_id) {
      saveCheckoutOrder({ ...order, server_order_id: remote.id });
    }
  } catch {
    // The local confirmation stays available if the backend cannot record the mock payment.
  }
}

export async function verifyMockPayment({
  razorpay_order_id, razorpay_payment_id, method, status, gateway, order, orderPayload,
}) {
  await new Promise((resolve) => setTimeout(resolve, 1500));
  if (status !== 'success') throw new Error('Simulated payment failed. Choose a test method or try again.');
  if (razorpay_order_id !== gateway?.razorpay_order_id || !paymentMethods.has(method)) {
    throw new Error('Invalid mock payment details.');
  }

  const paymentID = razorpay_payment_id ?? `pay_Pitor${Math.random().toString(36).slice(2, 10).toUpperCase().padEnd(8, '0')}`;
  const completed = recordCheckoutOrder({
    ...order,
    status: 'CONFIRMED',
    payment_status: 'PAID',
    payment_method: method,
    razorpay_order_id,
    razorpay_payment_id: paymentID,
    simulated: true,
  });
  void syncMockPayment(completed, gateway, orderPayload);
  return completed;
}
