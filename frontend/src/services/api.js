import axios from 'axios';
import { firebaseAuth } from '../auth/firebase';
import { readAuthSession, saveFirebaseSessionToken } from '../auth/sessionStorage';
import { deliveryStorageScope } from '../utils/deliveryLocation';

export const apiBase = import.meta.env.MODE === 'vercel'
  ? '/api'
  : (import.meta.env.VITE_API_URL || 'http://localhost:8080/api').replace(/\/+$/, '');

const api = axios.create({ baseURL: apiBase });

api.interceptors.request.use(async (config) => {
  if (config.skipAccount || config.accountScope === 'guest') return config;

  const firebaseUser = firebaseAuth?.currentUser;
  const cached = !firebaseUser ? readAuthSession() : null;
  const account = firebaseUser || (cached?.provider === 'password' ? cached : null);
  if (config.accountScope) {
    if (deliveryStorageScope(account, true) !== config.accountScope) {
      throw new Error('Your signed-in account changed. Try again.');
    }
  }

  const token = firebaseUser ? await firebaseUser.getIdToken() : account?.token;
  if (firebaseUser) {
    if (firebaseAuth.currentUser?.uid !== firebaseUser.uid) throw new Error('Your signed-in account changed. Try again.');
    saveFirebaseSessionToken(firebaseUser.uid, token);
  }
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export async function loginUser(credentials) {
  const { data } = await api.post('/auth/login', credentials, { skipAccount: true });
  return data;
}

export async function registerUser(payload) {
  const { data } = await api.post('/auth/register', payload, { skipAccount: true });
  return data;
}

export async function fetchProducts(filters = {}, signal) {
  const { data } = await api.get('/products', {
    skipAccount: true,
    signal,
    params: {
      search: filters.search || undefined,
      category: filters.category || undefined,
      in_stock: filters.inStock ? 'true' : undefined,
      sort: filters.sort || undefined,
    },
  });
  return data;
}

export async function fetchProductReviews(productId, signal) {
  const { data } = await api.get(`/products/${productId}/reviews`, { signal, skipAccount: true });
  return data;
}

export async function saveProductReview(productId, review) {
  const { data } = await api.post(`/products/${productId}/reviews`, review);
  return data;
}

export async function fetchWishlist(signal) {
  const { data } = await api.get('/wishlist', { signal });
  return data;
}

export async function toggleWishlist(productId) {
  const { data } = await api.post(`/wishlist/${productId}/toggle`);
  return data;
}

export async function restockProduct(productId, quantity) {
  const { data } = await api.post(`/inventory/${productId}/restock`, { quantity });
  return data;
}

export async function fetchAuditLogs() {
  const { data } = await api.get('/admin/audit-logs');
  return data;
}

export async function fetchAdminAnalytics(signal) {
  const { data } = await api.get('/admin/analytics', { signal });
  return data;
}

export async function createProduct(payload) {
  const { data } = await api.post('/admin/products', payload);
  return data;
}

export async function fetchOrders(signal) {
  const { data } = await api.get('/orders', { signal });
  return data;
}

export async function fetchMyOrders(signal) {
  const { data } = await api.get('/orders', { params: { scope: 'mine' }, signal, timeout: 10_000 });
  if (!Array.isArray(data)) throw new Error('Invalid order history response.');
  return data;
}

export async function fetchOrderInvoice(orderID) {
  const { data } = await api.get(`/orders/${orderID}/invoice`, { responseType: 'blob' });
  return data;
}

export async function cancelMyOrder(orderId) {
  const { data } = await api.post(`/orders/${orderId}/cancel`);
  return data;
}

export async function validateCoupon(code, subtotal) {
  const { data } = await api.post('/coupons/validate', { code, subtotal });
  return data;
}

export async function fetchCoupons() {
  const { data } = await api.get('/admin/coupons');
  return data;
}

export async function createCoupon(payload) {
  const { data } = await api.post('/admin/coupons', payload);
  return data;
}

export async function createOrder(orderPayload, idempotencyKey, { reservationIds = [], accountScope } = {}) {
  const payload = reservationIds.length
    ? { ...orderPayload, reservation_ids: reservationIds }
    : orderPayload;
  const { data } = await api.post('/orders', payload, {
    accountScope,
    headers: { 'Idempotency-Key': idempotencyKey },
    timeout: 15_000,
  });
  return data;
}

export async function createReservation(payload) {
  const { data } = await api.post('/reservations', payload);
  return data;
}

export async function simulatePayment(orderId, eventType) {
  const { data } = await api.post(`/orders/${orderId}/simulate-payment`, {
    event_type: eventType,
  });
  return data;
}

export async function createRazorpayOrder(orderId, idempotencyKey) {
  const { data } = await api.post('/payments/razorpay/create-order', { order_id: orderId }, {
    headers: { 'Idempotency-Key': idempotencyKey },
  });
  return data;
}

export async function requestMockOrder(order, accountScope) {
  const { data } = await api.post('/payments/mock-order', order, { accountScope, timeout: 5_000 });
  return data;
}

export async function authorizeMockRazorpayPayment(razorpayOrderId, status, method) {
  const { data } = await api.post('/payments/razorpay/mock-authorize', {
    razorpay_order_id: razorpayOrderId,
    status,
    method,
  });
  return data;
}

export async function verifyRazorpayPayment(payment) {
  const { data } = await api.post('/payments/razorpay/verify', payment, { timeout: 12_000 });
  return data;
}

export async function updateOrderStatus(orderId, status) {
  const { data } = await api.patch(`/orders/${orderId}/status`, { status });
  return data;
}

export async function createAdminStreamTicket() {
  const { data } = await api.post('/admin/stream-ticket');
  return data.ticket;
}

export async function fetchAddresses(signal) {
  const { data } = await api.get('/addresses', { signal });
  return data;
}

export async function saveAddress(address) {
  const { data } = await api.post('/addresses', address);
  return data;
}

export async function fetchGoogleAccount(idToken, { signal, pitorToken } = {}) {
  const options = {
    signal,
    timeout: 10_000,
    skipAccount: true,
    headers: pitorToken ? { Authorization: `Bearer ${pitorToken}` } : undefined,
  };
  const { data } = await api.post('/auth/firebase', { idToken }, options).catch((error) => {
    // Older deployments accept the same proof on their dedicated linking route.
    if (!pitorToken || error.response?.data?.code !== 'GOOGLE_LINK_REQUIRED') throw error;
    return api.post('/auth/firebase/link', { idToken }, options);
  });
  if (!(data?.user?.id > 0) || typeof data.token !== 'string' || !data.token) {
    throw new Error('Invalid Pitor session response.');
  }
  return data;
}

function productRequestOptions({ browserKey, accountScope }) {
  return {
    accountScope,
    timeout: 6_000,
    headers: browserKey ? { 'X-Product-Request-Key': browserKey } : undefined,
  };
}

export async function createProductRequest(request, identity) {
  const { id, product_name, category, max_budget, details, contact_email } = request;
  const { data } = await api.post('/product-requests', { id, product_name, category, max_budget, details, contact_email }, productRequestOptions(identity));
  if (data?.id !== id || typeof data.status !== 'string') throw new Error('Invalid product request response.');
  return data;
}

export async function fetchProductRequests(identity) {
  const { data } = await api.get('/product-requests', productRequestOptions(identity));
  if (!Array.isArray(data)) throw new Error('Invalid product request history.');
  return data;
}

export async function searchDeliveryLocations(query, signal) {
  const { data } = await api.get('/delivery-locations/search', { params: { q: query }, signal, timeout: 8_000, skipAccount: true });
  if (!Array.isArray(data)) throw new Error('Invalid location search response');
  return data;
}

export async function reverseDeliveryLocation(latitude, longitude, signal) {
  const { data } = await api.post('/delivery-locations/reverse', {
    latitude: Number(latitude.toFixed(3)),
    longitude: Number(longitude.toFixed(3)),
  }, { signal, timeout: 8_000, skipAccount: true });
  return data;
}
