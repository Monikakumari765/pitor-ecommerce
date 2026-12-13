import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Package, XCircle } from 'lucide-react';
import InvoiceDownloadButton from '../../components/InvoiceDownloadButton';
import { cancelMyOrder, fetchMyOrders } from '../../services/api';
import { isSimulatedOrder, paymentMethodLabel, readCheckoutOrders, saveCheckoutOrder } from '../../utils/checkoutOrders';
import { formatRupees } from '../../utils/currency';

const orderSteps = ['PENDING', 'PAID', 'PACKED', 'SHIPPED', 'DELIVERED'];

function OrderProgress({ status, startAtConfirmation }) {
  if (status === 'CANCELLED') {
    return (
      <div className="mt-5 inline-flex items-center gap-2 rounded-full bg-red-100 px-3 py-1.5 text-sm font-semibold text-red-700">
        <XCircle className="h-4 w-4" />
        Cancelled
      </div>
    );
  }

  const steps = startAtConfirmation ? ['CONFIRMED', 'PACKED', 'SHIPPED', 'DELIVERED'] : orderSteps;
  const activeStep = steps.indexOf(status);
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

export default function MyOrdersPage({ email, pitorSessionReady, refreshData }) {
  const [orders, setOrders] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadingError, setLoadingError] = useState('');
  const [cancellingOrderID, setCancellingOrderID] = useState(null);
  const [actionError, setActionError] = useState('');

  const loadOrders = useCallback(async () => {
    if (!pitorSessionReady) {
      setOrders(readCheckoutOrders(email));
      setLoadingError('');
      setIsLoading(false);
      return;
    }
    try {
      const remoteOrders = await fetchMyOrders();
      const cachedOrders = readCheckoutOrders(email);
      const cachedById = new Map(cachedOrders.map((order) => [String(order.server_order_id ?? order.id), order]));
      const localByKey = new Map(cachedOrders.filter((order) => order.local_only).map((order) => [order.id, order]));
      const remoteIds = new Set(remoteOrders.map((order) => String(order.id)));
      const remoteKeys = new Set(remoteOrders.map((order) => order.idempotency_key));
      const allOrders = [...remoteOrders.map((order) => ({
        ...(cachedById.get(String(order.id)) ?? localByKey.get(order.idempotency_key)),
        ...order,
        local_only: false,
      })),
        ...cachedOrders.filter((order) =>
          order.local_only && !remoteIds.has(String(order.server_order_id)) && !remoteKeys.has(order.id))];
      setOrders(allOrders.sort((left, right) => new Date(right.created_at) - new Date(left.created_at)));
      setLoadingError('');
    } catch (error) {
      setOrders(readCheckoutOrders(email));
      setLoadingError(error.response?.data?.error || 'Could not load your orders. Please try again.');
    } finally {
      setIsLoading(false);
    }
  }, [email, pitorSessionReady]);

  useEffect(() => {
    const timerID = window.setTimeout(() => {
      void loadOrders();
    }, 0);
    return () => window.clearTimeout(timerID);
  }, [loadOrders]);

  const handleCancel = async (orderID) => {
    setCancellingOrderID(orderID);
    setActionError('');
    try {
      const updatedOrder = await cancelMyOrder(orderID);
      setOrders((current) => current.map((order) => (
        order.id === updatedOrder.id ? { ...order, ...updatedOrder } : order
      )));
      const cached = readCheckoutOrders(email).find((order) =>
        String(order.server_order_id ?? order.id) === String(orderID) || order.id === updatedOrder.idempotency_key
      );
      if (cached) {
        try {
          saveCheckoutOrder({ ...cached, ...updatedOrder, id: cached.id, server_order_id: updatedOrder.id });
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
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">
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
      {isLoading && <p className="text-gray-600">Loading your orders…</p>}
      {!isLoading && !loadingError && orders.length === 0 && (
        <section className="rounded-xl border border-warm bg-white p-10 text-center">
          <Package className="mx-auto h-10 w-10 text-gray-400" />
          <h2 className="font-serif mt-4 text-lg font-semibold text-ink">No orders yet</h2>
          <p className="mt-1 text-sm text-gray-600">Your purchases will appear here.</p>
        </section>
      )}

      {orders.length > 0 && (
        <div className="space-y-5">
          {orders.map((order) => {
            const canCancel = !order.local_only && ['PENDING', 'CONFIRMED', 'PAID'].includes(order.status);
            const paymentId = order.razorpay_payment_id || order.payment_id;
            return (
              <article key={order.id} className="rounded-xl border border-warm bg-white p-5 shadow-sm sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h2 className="break-all font-serif text-lg font-bold text-ink">Order #{order.razorpay_order_id || order.order_id || order.id}</h2>
                    <p className="mt-1 text-sm text-gray-500">
                      {new Date(order.created_at).toLocaleString()}
                    </p>
                  </div>
                  <p className="text-lg font-bold text-ink">{formatRupees(Number(order.total_amount))}</p>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full border border-warm bg-cream px-2.5 py-1 text-forest">{paymentMethodLabel(order)}</span>
                  {isSimulatedOrder(order) && <span>Test payment</span>}
                  {paymentId && <span className="break-all">Payment ID: {paymentId}</span>}
                  {order.local_only && <span>Saved on this device</span>}
                </div>

                <OrderProgress
                  status={order.status}
                  startAtConfirmation={order.payment_method === 'cod' || order.status === 'CONFIRMED' ||
                    (isSimulatedOrder(order) && order.idempotency_key === order.razorpay_order_id)}
                />

                <ul className="mt-5 divide-y divide-gray-100 border-t border-gray-100">
                  {order.items.map((item) => (
                    <li key={item.product_id} className="flex items-center gap-3 py-3">
                      {item.image_url ? (
                        <img src={item.image_url} alt="" className="size-14 shrink-0 rounded-lg bg-gray-50 object-cover" />
                      ) : (
                        <div className="flex size-14 shrink-0 items-center justify-center rounded-lg bg-gray-50">
                          <Package className="h-6 w-6 text-gray-400" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-ink">{item.product_name}</p>
                        <p className="text-xs text-gray-500 [overflow-wrap:anywhere]">SKU: {item.sku} · Qty: {item.quantity}</p>
                      </div>
                      <p className="shrink-0 text-sm font-semibold text-gray-800">
                        {formatRupees(Number(item.unit_price) * item.quantity)}
                      </p>
                    </li>
                  ))}
                </ul>

                <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-gray-100 pt-4">
                  {!order.local_only && <InvoiceDownloadButton orderID={order.id} />}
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
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
