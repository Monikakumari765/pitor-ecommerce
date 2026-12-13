import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Package, XCircle } from 'lucide-react';
import InvoiceDownloadButton from '../../components/InvoiceDownloadButton';
import { cancelMyOrder, fetchMyOrders } from '../../services/api';

const orderSteps = ['PENDING', 'PAID', 'PACKED', 'SHIPPED', 'DELIVERED'];

function OrderProgress({ status }) {
  if (status === 'CANCELLED') {
    return (
      <div className="mt-5 inline-flex items-center gap-2 rounded-full bg-red-100 px-3 py-1.5 text-sm font-semibold text-red-700">
        <XCircle className="h-4 w-4" />
        Cancelled
      </div>
    );
  }

  const activeStep = orderSteps.indexOf(status);
  return (
    <ol aria-label={`Order progress: ${status}`} className="mt-6 grid grid-cols-5 gap-1">
      {orderSteps.map((step, index) => {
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

export default function MyOrdersPage({ refreshData }) {
  const [orders, setOrders] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadingError, setLoadingError] = useState('');
  const [cancellingOrderID, setCancellingOrderID] = useState(null);
  const [actionError, setActionError] = useState('');

  const loadOrders = useCallback(async () => {
    try {
      setOrders(await fetchMyOrders());
    } catch (error) {
      setLoadingError(error.response?.data?.error || 'Could not load your orders. Please try again.');
    } finally {
      setIsLoading(false);
    }
  }, []);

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
        order.id === updatedOrder.id ? updatedOrder : order
      )));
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

      {!loadingError && (
        <div className="space-y-5">
          {orders.map((order) => {
            const canCancel = order.status === 'PENDING' || order.status === 'PAID';
            return (
              <article key={order.id} className="rounded-xl border border-warm bg-white p-5 shadow-sm sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h2 className="font-serif text-lg font-bold text-ink">Order #{order.id}</h2>
                    <p className="mt-1 text-sm text-gray-500">
                      {new Date(order.created_at).toLocaleString()}
                    </p>
                  </div>
                  <p className="text-lg font-bold text-ink">${Number(order.total_amount).toFixed(2)}</p>
                </div>

                <OrderProgress status={order.status} />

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
                        ${(Number(item.unit_price) * item.quantity).toFixed(2)}
                      </p>
                    </li>
                  ))}
                </ul>

                <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-gray-100 pt-4">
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
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
