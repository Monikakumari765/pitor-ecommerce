import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { fetchMyOrders } from '../../services/api';
import { isSimulatedOrder, paymentMethodLabel, readCheckoutConfirmation } from '../../utils/checkoutOrders';
import { formatRupees } from '../../utils/currency';

function deliveryAddress(order) {
  let address = order.delivery_address ?? order.shipping_address;
  if (typeof address === 'string') {
    try { address = JSON.parse(address); } catch { return address; }
  }
  return typeof address === 'string' ? address : [address?.address, address?.city, address?.postal_code].filter(Boolean).join(', ');
}

export default function OrderConfirmationPage({ email, authReady, pitorSessionReady }) {
  const { orderId } = useParams();
  const { state } = useLocation();
  const [result, setResult] = useState(null);
  const cached = readCheckoutConfirmation(orderId, email);
  const submittedOrder = state?.order;
  const matchingState = submittedOrder && String(submittedOrder.id) === orderId && (
    submittedOrder.guest_checkout || (email && submittedOrder.customer_email?.toLowerCase() === email.toLowerCase())
  );
  const order = cached ?? (matchingState ? submittedOrder : null) ??
    (pitorSessionReady && result?.id === orderId && result.email === email ? result.order : null);

  useEffect(() => {
    if (order || !pitorSessionReady) return undefined;
    let current = true;
    fetchMyOrders()
      .then((orders) => {
        if (current) setResult({ id: orderId, email, order: orders.find((item) =>
          String(item.id) === orderId || item.razorpay_order_id === orderId || item.idempotency_key === orderId
        ) });
      })
      .catch(() => { if (current) setResult({ id: orderId, email }); });
    return () => { current = false; };
  }, [email, order, orderId, pitorSessionReady]);

  const confirmed = order && !['PENDING', 'CANCELLED'].includes(order.status);
  const paymentId = order?.payment_id || order?.razorpay_payment_id;

  return (
    <main className="mx-auto max-w-2xl px-4 py-10 sm:py-16">
      <section aria-labelledby="confirmation-title" className="rounded-xl border border-warm bg-paper p-5 sm:p-10">
        {confirmed && <CheckCircle2 size={35} className="text-forest" aria-hidden="true" />}
        <h1 id="confirmation-title" className="mt-3 font-serif text-3xl font-bold text-ink">
          {confirmed ? 'Order confirmed' : 'Order confirmation'}
        </h1>
        {!order ? (
          <p className="mt-3 text-stone-600" role="status">
            {authReady && (!pitorSessionReady || (result?.id === orderId && result.email === email))
              ? 'Could not find this order.'
              : 'Loading your order…'}
          </p>
        ) : (
          <>
            {order.local_only && order.server_order_id == null && <p className="mt-3 rounded-md bg-cream p-3 text-sm">This order is saved on this device.</p>}
            <dl className="my-5 grid gap-3 rounded-lg border border-warm p-4 text-sm">
              <div><dt className="font-semibold">Order ID</dt><dd className="break-all">{order.order_id || order.razorpay_order_id || order.id}</dd></div>
              <div>
                <dt className="font-semibold">Payment</dt>
                <dd>
                  {paymentMethodLabel(order)}{isSimulatedOrder(order) && ' · Test payment'}
                  {paymentId && <span className="block break-all">{paymentId}</span>}
                </dd>
              </div>
              <div><dt className="font-semibold">{order.payment_method === 'cod' ? 'Amount due on delivery' : 'Order total'}</dt><dd>{formatRupees(order.total_amount)}</dd></div>
              <div><dt className="font-semibold">Delivery address</dt><dd>{deliveryAddress(order)}</dd></div>
              {order.delivery_eta && <div><dt className="font-semibold">Estimated delivery</dt><dd>{[order.delivery_tier, order.delivery_eta].filter(Boolean).join(' · ')}</dd></div>}
            </dl>
            <ul className="divide-y divide-warm text-sm">
              {(order.items ?? []).map((item) => (
                <li key={item.product_id} className="flex justify-between gap-3 py-2">
                  <span>{item.product_name} × {item.quantity}</span>
                  <span className="shrink-0">{formatRupees(item.unit_price * item.quantity)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        <Link to="/account/orders" className="mt-5 inline-flex items-center rounded-md bg-forest px-4 py-2.5 font-semibold text-white hover:bg-forest-hover">
          View My Orders
        </Link>
      </section>
    </main>
  );
}
