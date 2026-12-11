import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:8080/api',
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('pitor_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export async function loginUser(credentials) {
  const { data } = await api.post('/auth/login', credentials);
  return data;
}

export async function registerUser(payload) {
  const { data } = await api.post('/auth/register', payload);
  return data;
}

export async function fetchProducts() {
  const { data } = await api.get('/products');
  return data;
}

export async function restockProduct(productId, quantity) {
  const { data } = await api.post(`/inventory/${productId}/restock`, { quantity });
  return data;
}

export async function fetchOrders() {
  const { data } = await api.get('/orders');
  return data;
}

export async function createOrder(orderPayload, idempotencyKey) {
  const { data } = await api.post('/orders', orderPayload, {
    headers: { 'Idempotency-Key': idempotencyKey },
  });
  return data;
}

export async function updateOrderStatus(orderId, status) {
  const { data } = await api.patch(`/orders/${orderId}/status`, { status });
  return data;
}
