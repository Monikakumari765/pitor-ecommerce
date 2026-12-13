const ordersKey = 'pitor_orders';

function storedOrders() {
  try {
    const orders = JSON.parse(localStorage.getItem(ordersKey) ?? '[]');
    return Array.isArray(orders) ? orders : [];
  } catch {
    return [];
  }
}

export function matchesCheckoutAccount(order, user) {
  if (!order || !user) return false;
  if (order.firebaseUid) return user.provider !== 'password' && order.firebaseUid === user.uid;
  if (user.provider === 'google' && !user.id && !order.guest_checkout) return false;
  return Boolean(user.email && typeof order.customer_email === 'string' &&
    order.customer_email.trim().toLowerCase() === user.email.trim().toLowerCase());
}

export function readCheckoutOrders(user) {
  return user ? storedOrders().filter((order) => matchesCheckoutAccount(order, user)) : [];
}

export function checkoutOrderId(order) {
  return order.order_id || order.razorpay_order_id ||
    (order.idempotency_key?.startsWith('order_Pitor') ? order.idempotency_key : order.id);
}

function orderIdentifiers(order) {
  return [order.order_id, order.razorpay_order_id, order.idempotency_key, order.server_order_id, order.id]
    .filter((id) => id != null && id !== '')
    .map(String);
}

export function mergeCheckoutOrders(localOrders, remoteOrders = []) {
  const localById = new Map();
  for (const order of localOrders) {
    for (const id of orderIdentifiers(order)) {
      if (!localById.has(id)) localById.set(id, order);
    }
  }

  const seen = new Set();
  const merged = [];
  for (const remote of remoteOrders) {
    const remoteIds = orderIdentifiers(remote);
    const cached = remoteIds.map((id) => localById.get(id)).find(Boolean);
    const ids = cached ? [...remoteIds, ...orderIdentifiers(cached)] : remoteIds;
    const duplicate = ids.some((id) => seen.has(id));
    ids.forEach((id) => seen.add(id));
    if (!duplicate) {
      merged.push({
        ...cached,
        ...remote,
        order_id: remote.order_id || remote.razorpay_order_id || (cached && checkoutOrderId(cached)) || checkoutOrderId(remote),
        delivery_eta: remote.delivery_eta || cached?.delivery_eta,
        local_only: false,
      });
    }
  }
  for (const local of localOrders) {
    const ids = orderIdentifiers(local);
    const duplicate = ids.some((id) => seen.has(id));
    ids.forEach((id) => seen.add(id));
    if (ids.length && !duplicate) merged.push({ ...local, local_only: true });
  }
  return merged.sort((left, right) => (Date.parse(right.created_at) || 0) - (Date.parse(left.created_at) || 0));
}

export function formatCheckoutAddress(order) {
  let address = order.delivery_address ?? order.shipping_address;
  if (typeof address === 'string') {
    try { address = JSON.parse(address); } catch { return address; }
  }
  if (typeof address === 'string') return address;
  return [
    address?.address || address?.address_line || address?.street,
    address?.city,
    address?.state,
    address?.postal_code || address?.pincode,
  ].filter(Boolean).join(', ');
}

export function checkoutTotalPaid(order) {
  const status = order.status?.toUpperCase();
  if (order.payment_method === 'cod' && status === 'DELIVERED') return order.total_amount;
  if (order.total_paid != null) return order.total_paid;
  if (order.payment_method === 'cod' || status === 'PENDING') return 0;
  if (status === 'CANCELLED' && !order.payment_id && !order.razorpay_payment_id) return 0;
  return order.total_amount;
}

export function readCheckoutConfirmation(id, user) {
  return storedOrders().find((order) =>
    order && (String(order.id) === id || String(checkoutOrderId(order)) === id) &&
      (order.guest_checkout || matchesCheckoutAccount(order, user))
  );
}

export function saveCheckoutOrder(order) {
  const saved = storedOrders().filter((item) =>
    !matchesCheckoutAccount(item, { uid: order.firebaseUid, email: order.customer_email }) ||
      String(checkoutOrderId(item)) !== String(checkoutOrderId(order))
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
  const paymentId = order.razorpay_payment_id || order.payment_id;
  return Boolean(order.simulated || order.payment_method === 'razorpay_mock' ||
    paymentId?.startsWith('pay_Pitor') || paymentId?.startsWith('pay_mock_'));
}
