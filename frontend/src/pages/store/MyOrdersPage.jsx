import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Package } from 'lucide-react';
import InvoiceDownloadButton from '../../components/InvoiceDownloadButton';
import ProductImage from '../../components/ProductImage';
import { cancelMyOrder, fetchMyOrders } from '../../services/api';
import {
  checkoutOrderId, checkoutTotalPaid, formatCheckoutAddress, isSimulatedOrder, mergeCheckoutOrders,
  paymentMethodLabel, readCheckoutOrders, saveCheckoutOrder,
} from '../../utils/checkoutOrders';
import { formatRupees } from '../../utils/currency';

const orderSteps = ['PENDING', 'PAID', 'PACKED', 'SHIPPED', 'DELIVERED'];
const formatOrderDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format;
const orderStatusColors = {
  PENDING: 'bg-amber-100 text-amber-900',
  CANCELLED: 'bg-red-100 text-red-800',
};

function OrderProgress({ status, startAtConfirmation }) {
  const steps = startAtConfirmation ? ['CONFIRMED', 'PACKED', 'SHIPPED', 'DELIVERED'] : orderSteps;
  const activeStep = steps.indexOf(status);
  if (activeStep === -1) return null;

  return (
    <ol aria-label={`Order progress: ${status}`} className={`mt-6 grid gap-1 ${startAtConfirmation ? 'grid-cols-4' : 'grid-cols-5'}`}>
      {steps.map((step, index) => {
        const complete = index <= activeStep;
        return (
          <li key={step} className="min-w-0 text-center">
            <span
              className={`mx-auto flex h-7 w-7 items-center justify-center rounded-full ${
                complete ? 'bg-forest text-white' : 'bg-gray-200 text-gray-500'
              }`}
            >
              {complete ? <CheckCircle2 className="h-4 w-4" /> : <span className="text-xs">{index + 1}</span>}
            </span>
            <span className={`mt-2 block truncate text-[10px] font-semibold sm:text-xs ${complete ? 'text-blue-700' : 'text-gray-500'}`}>
              {step}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export default function MyOrdersPage({ user, refreshData }) {
  const [orders, setOrders] = useState(() => mergeCheckoutOrders(readCheckoutOrders(user)));
  const [isLoading, setIsLoading] = useState(true);
  const [loadingError, setLoadingError] = useState('');
  const [cancellingOrderID, setCancellingOrderID] = useState(null);
  const [actionError, setActionError] = useState('');

  const loadOrders = useCallback(async (signal) => {
    try {
      const remoteOrders = await fetchMyOrders(signal);
      if (signal?.aborted) return;
      setOrders(mergeCheckoutOrders(readCheckoutOrders(user), remoteOrders));
      setLoadingError('');
    } catch (error) {
      if (signal?.aborted) return;
      setOrders(mergeCheckoutOrders(readCheckoutOrders(user)));
      setLoadingError(error.response?.data?.error || 'Could not load your orders. Please try again.');
    } finally {
      if (!signal?.aborted) setIsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => void loadOrders(controller.signal), 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [loadOrders]);

  const handleCancel = async (orderID) => {
    setCancellingOrderID(orderID);
    setActionError('');
    try {
      const updatedOrder = await cancelMyOrder(orderID);
      setOrders((current) => current.map((order) => (
        order.id === updatedOrder.id ? { ...order, ...updatedOrder } : order
      )));
      const receiptIds = [updatedOrder.razorpay_order_id, updatedOrder.idempotency_key].filter(Boolean);
      const cached = readCheckoutOrders(user).find((order) =>
        String(order.server_order_id ?? order.id) === String(orderID) ||
        receiptIds.includes(checkoutOrderId(order))
      );
      if (cached) {
        try {
          saveCheckoutOrder({
            ...cached, ...updatedOrder, id: cached.id, order_id: checkoutOrderId(cached), server_order_id: updatedOrder.id,
          });
        } catch { /* Keep the server result visible. */ }
      }
      const refreshed = await refreshData();
      if (!refreshed) {
        setActionError('Order cancelled, but live inventory could not be refreshed.');
      }
    } catch (error) {
      setActionError(error.response?.data?.error || 'Could not cancel this order. Please refresh and try again.');
      if (error.response?.status === 409) {
        void loadOrders();
      }
    } finally {
      setCancellingOrderID(null);
    }
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8">
        <p className="text-sm font-semibold uppercase tracking-wide text-forest">Your account</p>
        <h1 className="font-serif mt-1 text-3xl font-bold text-ink">My Orders</h1>
      </div>

      {actionError && (
        <div role="alert" className="mb-5 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {actionError}
        </div>
      )}
      {loadingError && (
        <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">
          <p>{loadingError}</p>
          <button
            type="button"
            onClick={() => {
              setIsLoading(true);
              setLoadingError('');
              void loadOrders();
            }}
            className="mt-3 font-semibold underline"
          >
            Retry
          </button>
        </div>
      )}
      {isLoading && orders.length === 0 && <p role="status" className="text-gray-600">Loading your orders…</p>}
      {!isLoading && !loadingError && orders.length === 0 && (
        <section className="rounded-xl border border-warm bg-white p-10 text-center">
          <Package className="mx-auto h-10 w-10 text-gray-400" />
          <h2 className="font-serif mt-4 text-lg font-semibold text-ink">No orders yet</h2>
          <p className="mt-1 text-sm text-gray-600">Your purchases will appear here.</p>
          <Link to="/#catalog" className="mt-5 inline-flex rounded-md bg-forest px-4 py-2.5 text-sm font-semibold text-white hover:bg-forest-hover">
            Continue Shopping
          </Link>
        </section>
      )}

      {orders.length > 0 && (
        <div className="space-y-5">
          {orders.map((order) => {
            const id = checkoutOrderId(order);
            const status = order.status?.toUpperCase() || 'UNKNOWN';
            const date = Date.parse(order.created_at);
            const cashOnDelivery = order.payment_method === 'cod';
            const simulated = isSimulatedOrder(order);
            const canCancel = !order.local_only && ['PENDING', 'CONFIRMED', 'PAID'].includes(status);
            const paymentId = order.razorpay_payment_id || order.payment_id;
            const paid = checkoutTotalPaid(order);
            return (
              <article key={id} className="rounded-xl border border-warm bg-paper p-5 shadow-sm sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <h2 className="break-all font-serif text-lg font-bold text-ink">Order #{id}</h2>
                    <p className="mt-1 text-sm text-gray-500">
                      {Number.isFinite(date) ? <time dateTime={order.created_at}>{formatOrderDate(date)}</time> : 'Order date unavailable'}
                    </p>
                  </div>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${orderStatusColors[status] ?? 'bg-cream text-forest'}`}>
                    {status.charAt(0) + status.slice(1).toLowerCase()}
                  </span>
                </div>
                <dl className="mt-4 grid gap-4 rounded-lg border border-warm bg-cream p-4 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="font-semibold text-ink">Delivery Address</dt>
                    <dd className="mt-1 break-words">{formatCheckoutAddress(order) || 'Address unavailable'}</dd>
                    <dd className="mt-1 text-stone-600">
                      Estimated delivery · {order.delivery_eta ? [order.delivery_tier, order.delivery_eta].filter(Boolean).join(' · ') : 'Unavailable'}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-ink">Payment Method</dt>
                    <dd className="mt-1">{simulated ? 'Razorpay Mock' : paymentMethodLabel({ ...order, status })}</dd>
                    {simulated && status !== 'CANCELLED' && ['upi', 'card', 'netbanking'].includes(order.payment_method) && (
                      <dd className="mt-1 text-stone-600">{paymentMethodLabel({ ...order, status })}</dd>
                    )}
                    {paymentId && <dd className="mt-1 break-all text-xs text-stone-600">Payment ID: {paymentId}</dd>}
                  </div>
                </dl>

                <OrderProgress
                  status={status}
                  startAtConfirmation={cashOnDelivery || status === 'CONFIRMED' ||
                    (simulated && order.idempotency_key === order.razorpay_order_id)}
                />

                <ul aria-label="Order items" className="mt-5 divide-y divide-warm border-t border-warm">
                  {(order.items ?? []).map((item) => (
                    <li key={item.product_id} className="flex items-center gap-3 py-3">
                      <ProductImage src={item.image_url} className="size-14 shrink-0 rounded-lg" />
                      <div className="min-w-0 flex-1">
                        <p className="break-words font-semibold text-ink">{item.product_name}</p>
                        <p className="text-xs text-gray-500 [overflow-wrap:anywhere]">{item.sku && `SKU: ${item.sku} · `}Qty: {item.quantity}</p>
                      </div>
                      <p className="shrink-0 text-sm font-semibold text-gray-800">
                        {formatRupees(Number(item.unit_price) * item.quantity)}
                      </p>
                    </li>
                  ))}
                </ul>

                <div className="flex flex-wrap items-end justify-between gap-3 border-t border-warm pt-4">
                  <dl className="text-sm text-ink">
                    <dt>Total Paid</dt>
                    <dd className="text-lg font-bold tabular-nums">{formatRupees(Number(paid))}</dd>
                    {cashOnDelivery && status !== 'DELIVERED' && status !== 'CANCELLED' && (
                      <dd className="text-sm text-stone-600">Due on delivery · {formatRupees(Number(order.total_amount) - Number(paid))}</dd>
                    )}
                    {order.local_only && <dd className="mt-1 text-xs text-stone-600">Saved on this device</dd>}
                  </dl>
                  {!order.local_only && (
                    <div className="flex flex-wrap items-center gap-2">
                      <InvoiceDownloadButton orderID={order.id} />
                      {canCancel && (
                        <button
                          type="button"
                          disabled={cancellingOrderID === order.id}
                          onClick={() => void handleCancel(order.id)}
                          className="rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:cursor-wait disabled:opacity-60"
                        >
                          {cancellingOrderID === order.id ? 'Cancelling…' : 'Cancel Order'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
