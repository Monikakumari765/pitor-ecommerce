import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, CreditCard, LockKeyhole } from 'lucide-react';
import { createOrder, createReservation, simulatePayment } from '../../services/api';

const inputClassName =
  'w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm text-gray-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100';

export default function CheckoutPage({
  cart = [],
  clearCart,
  refreshData,
}) {
  const [shippingAddress, setShippingAddress] = useState({
    fullName: '',
    email: '',
    address: '',
    city: '',
    postalCode: '',
  });
  const [cardDetails, setCardDetails] = useState({
    cardholderName: '',
    cardNumber: '',
    expiry: '',
    cvv: '',
  });
  const [confirmation, setConfirmation] = useState(null);
  const [paymentOrder, setPaymentOrder] = useState(null);
  const [isSimulatingPayment, setIsSimulatingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [reservationError, setReservationError] = useState('');
  const [reservationIds, setReservationIds] = useState([]);
  const [reservationExpiry, setReservationExpiry] = useState(null);
  const [remainingSeconds, setRemainingSeconds] = useState(null);
  const [isReserving, setIsReserving] = useState(false);
  const idempotencyKeyRef = useRef(null);
  const initialReservationAttemptedRef = useRef(false);

  const subtotal = cart.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0,
  );
  const shipping = subtotal === 0 || subtotal > 50 ? 0 : 5.99;
  const total = subtotal + shipping;

  const handleChange = (event, setter) => {
    const { name, value } = event.target;
    setter((current) => ({ ...current, [name]: value }));
  };

  const reserveCartStock = useCallback(async () => {
    if (cart.length === 0 || isReserving) return;
    setIsReserving(true);
    setReservationError('');
    try {
      const result = await createReservation({
        customer_email: shippingAddress.email,
        items: cart.map((item) => ({
          product_id: item.id,
          quantity: item.quantity,
        })),
      });
      const reservations = result.reservations || [result];
      const ids = reservations.map((reservation) => reservation.reservation_id);
      const expiresAt = reservations
        .map((reservation) => new Date(reservation.expires_at))
        .sort((left, right) => left - right)[0];
      if (ids.some((id) => !id) || !expiresAt || Number.isNaN(expiresAt.getTime())) {
        throw new Error('The server returned an invalid stock reservation.');
      }
      setReservationIds(ids);
      setReservationExpiry(expiresAt);
    } catch (error) {
      setReservationIds([]);
      setReservationExpiry(null);
      setRemainingSeconds(0);
      setReservationError(
        error.response?.data?.error || error.message || 'Could not reserve your stock. Please try again.',
      );
    } finally {
      setIsReserving(false);
    }
  }, [cart, isReserving, shippingAddress.email]);

  useEffect(() => {
    if (cart.length > 0 && !initialReservationAttemptedRef.current) {
      initialReservationAttemptedRef.current = true;
      void reserveCartStock();
    }
  }, [cart.length, reserveCartStock]);

  useEffect(() => {
    if (!reservationExpiry) return undefined;
    const updateRemaining = () => {
      setRemainingSeconds(Math.max(0, Math.ceil((reservationExpiry.getTime() - Date.now()) / 1000)));
    };
    updateRemaining();
    const interval = window.setInterval(updateRemaining, 1000);
    return () => window.clearInterval(interval);
  }, [reservationExpiry]);

  const reservationReady = reservationIds.length > 0 && remainingSeconds > 0;
  const countdown = remainingSeconds == null
    ? '10:00'
    : `${String(Math.floor(remainingSeconds / 60)).padStart(2, '0')}:${String(remainingSeconds % 60).padStart(2, '0')}`;
  const reservedUntil = reservationExpiry?.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (cart.length === 0 || isSubmitting || !reservationReady) return;

    setIsSubmitting(true);
    setSubmitError('');
    try {
      const order = await createOrder(
        {
          customer_name: shippingAddress.fullName,
          customer_email: shippingAddress.email,
          shipping_address: {
            address: shippingAddress.address,
            city: shippingAddress.city,
            postal_code: shippingAddress.postalCode,
          },
          items: cart.map((item) => ({
            product_id: item.id,
            quantity: item.quantity,
          })),
        },
        (idempotencyKeyRef.current ??= crypto.randomUUID()),
        reservationIds,
      );
      idempotencyKeyRef.current = null;
      setPaymentOrder(order);
    } catch (error) {
      const isOutOfStock = error.response?.status === 409;
      if (error.response?.data?.error?.includes('reservation expired')) {
        setReservationIds([]);
        setReservationExpiry(null);
        setRemainingSeconds(0);
      }
      setSubmitError(
        isOutOfStock
          ? error.response?.data?.error || 'One or more items are no longer available. Your cart has not been cleared.'
          : 'We could not place your order. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSimulatePayment = async (eventType) => {
    if (!paymentOrder || isSimulatingPayment || paymentOrder.status !== 'PENDING') return;

    setIsSimulatingPayment(true);
    setPaymentError('');
    try {
      const result = await simulatePayment(paymentOrder.id, eventType);
      if (!['PAID', 'CANCELLED'].includes(result.order_status)) {
        throw new Error('The server did not return a final payment status.');
      }
      const updatedOrder = { ...paymentOrder, status: result.order_status };
      setPaymentOrder(updatedOrder);
      if (updatedOrder.status === 'PAID') {
        clearCart();
      }
      try {
        await refreshData();
      } catch {
        setPaymentError('Payment was recorded, but the latest store data could not be refreshed.');
      }
    } catch (error) {
      setPaymentError(
        error.response?.data?.error || error.message || 'Could not process the simulated payment.',
      );
    } finally {
      setIsSimulatingPayment(false);
    }
  };

  const retryCheckoutAfterFailure = () => {
    idempotencyKeyRef.current = null;
    setPaymentOrder(null);
    setPaymentError('');
    setReservationIds([]);
    setReservationExpiry(null);
    setRemainingSeconds(0);
    void reserveCartStock();
  };

  if (confirmation) {
    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-16">
        <section className="rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm sm:p-12">
          <CheckCircle2 className="mx-auto h-16 w-16 text-green-500" />
          <p className="mt-5 text-sm font-semibold uppercase tracking-wide text-blue-600">
            Order received
          </p>
          <h1 className="mt-2 text-3xl font-bold text-gray-900">Thank you for your order!</h1>
          <p className="mt-3 text-gray-600">
            Your order is being processed. A confirmation will be sent to {confirmation.customer_email}.
          </p>
          <div className="mx-auto mt-8 max-w-sm rounded-xl bg-gray-50 p-5 text-left">
            <div className="flex items-center justify-between gap-4">
              <span className="text-sm text-gray-500">Order ID</span>
              <span className="font-semibold text-gray-900">{confirmation.id}</span>
            </div>
            <div className="mt-4 flex items-center justify-between gap-4">
              <span className="text-sm text-gray-500">Order status</span>
              <span
                className={`rounded-full px-3 py-1 text-xs font-bold ${
                  confirmation.status === 'PAID'
                    ? 'bg-green-100 text-green-700'
                    : 'bg-amber-100 text-amber-700'
                }`}
              >
                {confirmation.status}
              </span>
            </div>
            <div className="mt-4 flex items-center justify-between gap-4">
              <span className="text-sm text-gray-500">Total</span>
              <span className="font-bold text-gray-900">
                ${Number(confirmation.total_amount).toFixed(2)}
              </span>
            </div>
          </div>
          <Link
            to="/"
            className="mt-8 inline-flex rounded-lg bg-blue-600 px-5 py-3 font-semibold text-white hover:bg-blue-700"
          >
            Continue Shopping
          </Link>
        </section>
      </main>
    );
  }

  if (paymentOrder) {
    const isPending = paymentOrder.status === 'PENDING';
    const wasSuccessful = paymentOrder.status === 'PAID';
    return (
      <main className="mx-auto max-w-2xl px-4 py-16">
        <section
          aria-labelledby="payment-simulator-title"
          className="rounded-2xl border border-gray-200 bg-white p-8 shadow-sm sm:p-10"
        >
          <div className="flex items-center gap-3">
            <CreditCard className="h-7 w-7 text-blue-600" />
            <h1 id="payment-simulator-title" className="text-2xl font-bold text-gray-900">
              Payment Gateway Simulator
            </h1>
          </div>
          <p className="mt-4 text-gray-600">
            Order <span className="font-semibold text-gray-900">#{paymentOrder.id}</span>
          </p>
          <p className="mt-2 text-gray-700" aria-live="polite">
            Payment status:{' '}
            <span className={`font-bold ${wasSuccessful ? 'text-green-700' : isPending ? 'text-amber-700' : 'text-red-700'}`}>
              {paymentOrder.status}
            </span>
          </p>
          {paymentError && (
            <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">
              {paymentError}
            </p>
          )}
          {isPending && (
            <div className="mt-7 grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                disabled={isSimulatingPayment}
                onClick={() => handleSimulatePayment('payment.succeeded')}
                className="rounded-lg bg-green-600 px-4 py-3 font-semibold text-white hover:bg-green-700 disabled:cursor-wait disabled:opacity-70"
              >
                {isSimulatingPayment ? 'Processing…' : 'Simulate Payment Success'}
              </button>
              <button
                type="button"
                disabled={isSimulatingPayment}
                onClick={() => handleSimulatePayment('payment.failed')}
                className="rounded-lg bg-red-600 px-4 py-3 font-semibold text-white hover:bg-red-700 disabled:cursor-wait disabled:opacity-70"
              >
                {isSimulatingPayment ? 'Processing…' : 'Simulate Payment Failure'}
              </button>
            </div>
          )}
          {wasSuccessful && (
            <button
              type="button"
              onClick={() => setConfirmation(paymentOrder)}
              className="mt-7 rounded-lg bg-blue-600 px-5 py-3 font-semibold text-white hover:bg-blue-700"
            >
              Continue
            </button>
          )}
          {paymentOrder.status === 'CANCELLED' && (
            <div className="mt-7">
              <p className="text-sm text-gray-600">The payment failed and the reserved stock was restored.</p>
              <button
                type="button"
                onClick={retryCheckoutAfterFailure}
                className="mt-4 rounded-lg bg-blue-600 px-5 py-3 font-semibold text-white hover:bg-blue-700"
              >
                Return to checkout
              </button>
            </div>
          )}
        </section>
      </main>
    );
  }

  if (cart.length === 0) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-gray-900">Nothing to check out yet</h1>
        <p className="mt-2 text-gray-600">Add items to your cart before placing an order.</p>
        <Link to="/" className="mt-6 inline-flex font-semibold text-blue-600 hover:text-blue-700">
          <ArrowLeft className="mr-2 h-5 w-5" />
          Return to shopping
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Link to="/cart" className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:text-blue-700">
        <ArrowLeft className="h-4 w-4" />
        Back to cart
      </Link>
      <div className="mb-8">
        <p className="text-sm font-semibold uppercase tracking-wide text-blue-600">Secure checkout</p>
        <h1 className="mt-1 text-3xl font-bold text-gray-900">Complete your order</h1>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 items-start gap-8 lg:grid-cols-5">
        {submitError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 lg:col-span-5"
          >
            {submitError}
          </div>
        )}
        <div className="space-y-6 lg:col-span-3">
          <section className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
            <h2 className="text-lg font-bold text-gray-900">Review your order</h2>
            <div className="mt-4 divide-y divide-gray-100">
              {cart.map((item) => (
                <div key={item.id} className="flex items-center gap-4 py-4 first:pt-0 last:pb-0">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-gray-50 text-3xl">
                    {item.image || item.image_url || '🛍️'}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-gray-900">{item.name}</p>
                    <p className="mt-1 text-sm text-gray-500">Quantity: {item.quantity}</p>
                  </div>
                  <p className="font-semibold text-gray-900">
                    ${(item.price * item.quantity).toFixed(2)}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
            <h2 className="text-lg font-bold text-gray-900">Shipping address</h2>
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium text-gray-700">
                Full Name
                <input required autoComplete="name" name="fullName" value={shippingAddress.fullName} onChange={(event) => handleChange(event, setShippingAddress)} className={`${inputClassName} mt-1.5`} />
              </label>
              <label className="text-sm font-medium text-gray-700">
                Email
                <input required type="email" autoComplete="email" name="email" value={shippingAddress.email} onChange={(event) => handleChange(event, setShippingAddress)} className={`${inputClassName} mt-1.5`} />
              </label>
              <label className="text-sm font-medium text-gray-700 sm:col-span-2">
                Address
                <input required autoComplete="street-address" name="address" value={shippingAddress.address} onChange={(event) => handleChange(event, setShippingAddress)} className={`${inputClassName} mt-1.5`} />
              </label>
              <label className="text-sm font-medium text-gray-700">
                City
                <input required autoComplete="address-level2" name="city" value={shippingAddress.city} onChange={(event) => handleChange(event, setShippingAddress)} className={`${inputClassName} mt-1.5`} />
              </label>
              <label className="text-sm font-medium text-gray-700">
                Postal Code
                <input required autoComplete="postal-code" name="postalCode" value={shippingAddress.postalCode} onChange={(event) => handleChange(event, setShippingAddress)} className={`${inputClassName} mt-1.5`} />
              </label>
            </div>
          </section>
        </div>

        <aside className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6 lg:col-span-2">
          <div className="flex items-center gap-2">
            <CreditCard className="h-5 w-5 text-blue-600" />
            <h2 className="text-lg font-bold text-gray-900">Payment Details</h2>
          </div>
          <div className="mt-4 rounded-lg border border-blue-100 bg-blue-50 px-4 py-3">
            <p className="text-sm font-semibold text-blue-900">
              {reservedUntil ? `Stock reserved for ${reservedUntil}` : 'Reserving stock for checkout'}
            </p>
            <p className="mt-1 text-sm text-blue-800">
              {isReserving ? 'Securing items…' : `Reservation expires in ${countdown}`}
            </p>
            {reservationError && (
              <p role="alert" className="mt-2 text-sm text-red-700">{reservationError}</p>
            )}
            {remainingSeconds === 0 && !isReserving && (
              <button
                type="button"
                onClick={reserveCartStock}
                disabled={isReserving}
                className="mt-3 rounded-md border border-blue-300 bg-white px-3 py-1.5 text-sm font-semibold text-blue-700 hover:bg-blue-100 disabled:cursor-wait disabled:opacity-70"
              >
                {isReserving ? 'Reserving stock…' : 'Re-reserve Stock'}
              </button>
            )}
          </div>
          <div className="mt-4 flex items-center gap-2" aria-label="Accepted payment methods">
            <span className="rounded border border-gray-200 px-2.5 py-1 text-xs font-bold italic text-blue-800">VISA</span>
            <span className="flex items-center gap-1 rounded border border-gray-200 px-2.5 py-1 text-xs font-semibold text-gray-700">
              <span className="h-3 w-3 rounded-full bg-red-500" />
              <span className="-ml-2 h-3 w-3 rounded-full bg-amber-400/90" />
              Mastercard
            </span>
            <span className="rounded border border-gray-200 px-2.5 py-1 text-xs font-bold text-blue-700">PayPal</span>
          </div>

          <div className="mt-5 space-y-4">
            <label className="block text-sm font-medium text-gray-700">
              Cardholder Name
              <input required autoComplete="cc-name" name="cardholderName" value={cardDetails.cardholderName} onChange={(event) => handleChange(event, setCardDetails)} className={`${inputClassName} mt-1.5`} />
            </label>
            <label className="block text-sm font-medium text-gray-700">
              Card Number
              <input required inputMode="numeric" autoComplete="cc-number" name="cardNumber" value={cardDetails.cardNumber} onChange={(event) => handleChange(event, setCardDetails)} placeholder="1234 5678 9012 3456" className={`${inputClassName} mt-1.5`} />
            </label>
            <div className="grid grid-cols-2 gap-4">
              <label className="text-sm font-medium text-gray-700">
                Expiry
                <input required autoComplete="cc-exp" name="expiry" value={cardDetails.expiry} onChange={(event) => handleChange(event, setCardDetails)} placeholder="MM/YY" className={`${inputClassName} mt-1.5`} />
              </label>
              <label className="text-sm font-medium text-gray-700">
                CVV
                <input required inputMode="numeric" autoComplete="cc-csc" name="cvv" value={cardDetails.cvv} onChange={(event) => handleChange(event, setCardDetails)} placeholder="123" className={`${inputClassName} mt-1.5`} />
              </label>
            </div>
          </div>

          <div className="mt-6 space-y-3 border-t border-gray-200 pt-5 text-sm">
            <div className="flex justify-between text-gray-600"><span>Subtotal</span><span>${subtotal.toFixed(2)}</span></div>
            <div className="flex justify-between text-gray-600"><span>Shipping</span><span>{shipping === 0 ? 'Free' : `$${shipping.toFixed(2)}`}</span></div>
            <div className="flex justify-between border-t border-gray-200 pt-3 text-base font-bold text-gray-900"><span>Total</span><span>${total.toFixed(2)}</span></div>
          </div>
          <button
            type="submit"
            disabled={isSubmitting || isReserving || !reservationReady}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3 font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-70"
          >
            <LockKeyhole className="h-4 w-4" />
            {isSubmitting ? 'Creating order…' : isReserving ? 'Reserving stock…' : 'Continue to Payment'}
          </button>
          <p className="mt-3 text-center text-xs text-gray-500">Your payment information is handled securely.</p>
        </aside>
      </form>
    </main>
  );
}
