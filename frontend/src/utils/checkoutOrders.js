const ordersKey = 'pitor_orders';

function storedOrders() {
  try {
    const orders = JSON.parse(localStorage.getItem(ordersKey) ?? '[]');
    return Array.isArray(orders) ? orders : [];
  } catch {
    return [];
  }
}

export function readCheckoutOrders(email) {
  return email ? storedOrders().filter((order) =>
    typeof order?.customer_email === 'string' && order.customer_email.toLowerCase() === email.toLowerCase()
  ) : [];
}

export function readCheckoutConfirmation(id, email) {
  return storedOrders().find((order) =>
    order && String(order.id) === id &&
    (order.guest_checkout || (email && order.customer_email?.toLowerCase() === email.toLowerCase()))
  );
}

export function saveCheckoutOrder(order) {
  const saved = storedOrders().filter((item) =>
    String(item?.id) !== String(order.id) ||
      typeof item?.customer_email !== 'string' ||
      item.customer_email.toLowerCase() !== order.customer_email.toLowerCase()
  );
  localStorage.setItem(ordersKey, JSON.stringify([order, ...saved]));
}

export function recordCheckoutOrder(order) {
  const completed = {
    ...order,
    order_id: order.razorpay_order_id || order.id,
    payment_id: order.razorpay_payment_id ?? null,
    total_paid: order.payment_method === 'cod' ? 0 : order.total_amount,
    created_at: new Date().toISOString(),
  };
  try {
    saveCheckoutOrder(completed);
  } catch (error) {
    throw new Error('Could not save your order on this device. Check that browser storage is available and try again.', { cause: error });
  }
  return completed;
}

export function paymentMethodLabel(order) {
  if (order.status === 'CANCELLED') return 'Cancelled';
  if (order.payment_method === 'cod') return 'COD · Pay on delivery';
  if (order.status === 'PENDING') return 'Online payment';
  if (Number(order.total_amount) === 0) return 'No payment due';
  const labels = { upi: 'UPI', card: 'Card', netbanking: 'Netbanking' };
  const method = labels[order.payment_method];
  return method ? `Paid via ${method}` : 'Paid online';
}

export function isSimulatedOrder(order) {
  return Boolean(order.simulated || order.razorpay_payment_id?.startsWith('pay_Pitor') || order.razorpay_payment_id?.startsWith('pay_mock_'));
}
