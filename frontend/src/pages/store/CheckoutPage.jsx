import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, CreditCard, LockKeyhole } from 'lucide-react';
import OrderTotals from '../../components/OrderTotals';
import OrderActionBar from '../../components/OrderActionBar';
import ProductImage from '../../components/ProductImage';
import RazorpayMockModal from '../../components/RazorpayMockModal';
import DeliveryDetails from '../../components/location/DeliveryDetails';
import {
  authorizeMockRazorpayPayment,
  createOrder,
  createRazorpayOrder,
  createReservation,
  fetchAddresses,
  saveAddress,
  validateCoupon,
  verifyRazorpayPayment,
} from '../../services/api';
import { addressLine } from '../../utils/deliveryLocation';
import { cartTotals } from '../../utils/bundle';
import { formatCompactRupees, formatRupees } from '../../utils/currency';
import { checkDelivery, getShippingFee, indianPincode } from '../../utils/deliveryService';
import { retryPaymentVerification } from '../../utils/paymentVerification';

const inputClassName =
  'w-full min-w-0 rounded-lg border border-gray-300 px-3 py-2.5 text-sm text-ink outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100';

let razorpayScriptPromise;

function loadRazorpayCheckout() {
  if (window.Razorpay) return Promise.resolve(true);
  if (!razorpayScriptPromise) {
    razorpayScriptPromise = new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => {
        if (!window.Razorpay) razorpayScriptPromise = null;
        resolve(Boolean(window.Razorpay));
      };
      script.onerror = () => {
        razorpayScriptPromise = null;
        resolve(false);
      };
      document.body.appendChild(script);
    });
  }
  return razorpayScriptPromise;
}

export default function CheckoutPage({
  cart = [],
  bundles,
  authUser,
  pitorSessionReady,
  deliveryZone,
  localDeliveryAddresses = [],
  clearCart,
  refreshData,
}) {
  const currentDeliveryAddress = deliveryZone?.street ? addressLine(deliveryZone) : '';
  const [shippingAddress, setShippingAddress] = useState({
    fullName: authUser?.displayName || authUser?.name || '',
    phone: '',
    address: currentDeliveryAddress,
    city: deliveryZone?.city ?? '',
    postalCode: deliveryZone?.pincode ?? '',
  });
  const [isLoadingAddresses, setIsLoadingAddresses] = useState(true);
  const [savedAddresses, setSavedAddresses] = useState([]);
  const [selectedAddressId, setSelectedAddressId] = useState(deliveryZone?.addressId || '');
  const [addressLabel, setAddressLabel] = useState('Home');
  const [defaultAddress, setDefaultAddress] = useState(false);
  const [isSavingAddress, setIsSavingAddress] = useState(false);
  const [addressError, setAddressError] = useState('');
  const [addressNotice, setAddressNotice] = useState('');
  const [deliveryLookup, setDeliveryLookup] = useState(null);
  const [deliveryRetry, setDeliveryRetry] = useState(0);
  const [previousDeliveryZone, setPreviousDeliveryZone] = useState(deliveryZone);
  const postalCode = shippingAddress.postalCode;
  const activeDelivery = deliveryZone?.pincode === postalCode ? deliveryZone : null;
  const checkoutDelivery = activeDelivery || (deliveryLookup?.pincode === postalCode ? deliveryLookup.result : null);
  const checkingDelivery = indianPincode.test(postalCode) && !checkoutDelivery;

  if (previousDeliveryZone !== deliveryZone) {
    setPreviousDeliveryZone(deliveryZone);
    if (deliveryZone) {
      setShippingAddress({
        ...shippingAddress,
        address: currentDeliveryAddress || (postalCode === deliveryZone.pincode ? shippingAddress.address : ''),
        city: deliveryZone.city,
        postalCode: deliveryZone.pincode,
      });
      setSelectedAddressId(String(deliveryZone.addressId ?? ''));
      setAddressNotice('');
    }
  }

  useEffect(() => {
    if (activeDelivery || !indianPincode.test(postalCode)) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      const result = await checkDelivery(postalCode, controller.signal);
      if (!controller.signal.aborted) setDeliveryLookup({ pincode: postalCode, result });
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [activeDelivery, deliveryRetry, postalCode]);

  useEffect(() => {
    if (!pitorSessionReady) return;
    const controller = new AbortController();
    fetchAddresses(controller.signal).then((addresses) => {
      if (!controller.signal.aborted) setSavedAddresses(addresses ?? []);
    }).catch(() => {
      if (!controller.signal.aborted) setAddressError('Could not load saved addresses.');
    }).finally(() => {
      if (!controller.signal.aborted) setIsLoadingAddresses(false);
    });
    return () => controller.abort();
  }, [pitorSessionReady]);

  const deliveryAddresses = [
    ...localDeliveryAddresses.map((address) => ({ ...address, address_line: addressLine(address) })),
    ...savedAddresses,
  ];
  const showUseDeliveryLocation = Boolean(deliveryZone && (
    shippingAddress.postalCode !== deliveryZone.pincode ||
    shippingAddress.city !== deliveryZone.city ||
    (currentDeliveryAddress && shippingAddress.address !== currentDeliveryAddress)
  ));

  function pickAddress(id) {
    setSelectedAddressId(id);
    setAddressError('');
    setAddressNotice('');
    const address = deliveryAddresses.find((item) => String(item.id) === id);
    setShippingAddress((current) => ({
      ...current,
      fullName: address?.full_name ?? (authUser?.displayName || authUser?.name || ''),
      phone: address?.phone ?? '',
      address: address?.address_line ?? currentDeliveryAddress,
      city: address?.city ?? deliveryZone?.city ?? '',
      postalCode: address?.pincode ?? deliveryZone?.pincode ?? '',
    }));
  }

  function changeShippingAddress(event) {
    setSelectedAddressId('');
    setAddressNotice('');
    const { name, value } = event.target;
    setShippingAddress((current) => ({ ...current, [name]: value }));
  }

  async function saveShippingAddress() {
    if (!pitorSessionReady || isLoadingAddresses || isSavingAddress) return;
    setIsSavingAddress(true);
    setAddressError('');
    setAddressNotice('');
    try {
      const address = await saveAddress({
        label: addressLabel,
        full_name: shippingAddress.fullName,
        phone: shippingAddress.phone,
        address_line: shippingAddress.address,
        city: shippingAddress.city,
        pincode: shippingAddress.postalCode,
        is_default: defaultAddress,
      });
      setSavedAddresses((current) => [
        address,
        ...current.map((item) => address.is_default ? { ...item, is_default: false } : item),
      ].sort((first, second) => Number(second.is_default) - Number(first.is_default) || second.id - first.id));
      setSelectedAddressId(String(address.id));
      setDefaultAddress(false);
      setAddressNotice('Address saved.');
    } catch (error) {
      setAddressError(error.response?.data?.error || 'Could not save your address.');
    } finally {
      setIsSavingAddress(false);
    }
  }

  const [paymentOrder, setPaymentOrder] = useState(null);
  const [razorpayOrder, setRazorpayOrder] = useState(null);
  const [isMockCheckoutOpen, setIsMockCheckoutOpen] = useState(false);
  const [isLiveCheckoutOpen, setIsLiveCheckoutOpen] = useState(false);
  const [paymentResponse, setPaymentResponse] = useState(null);
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [isPreparingPayment, setIsPreparingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [couponQuote, setCouponQuote] = useState(null);
  const [promoError, setPromoError] = useState('');
  const [isApplyingPromo, setIsApplyingPromo] = useState(false);
  const [reservationError, setReservationError] = useState('');
  const [reservationIds, setReservationIds] = useState([]);
  const [reservationExpiry, setReservationExpiry] = useState(null);
  const [remainingSeconds, setRemainingSeconds] = useState(null);
  const [isReserving, setIsReserving] = useState(false);
  const idempotencyKeyRef = useRef(null);
  const liveCheckoutRef = useRef(null);
  const initialReservationAttemptedRef = useRef(false);

  const { subtotal, bundleSavings, total: discountedSubtotal } = cartTotals(cart, bundles);
  const appliedCoupon = couponQuote?.subtotal === discountedSubtotal ? couponQuote : null;
  const shippingFee = getShippingFee(subtotal);
  const total = (appliedCoupon?.final_total ?? discountedSubtotal) + shippingFee;
  const promoNeedsApplying = Boolean(promoCode.trim() && !appliedCoupon);

  const applyPromo = async () => {
    if (!pitorSessionReady || !promoCode.trim() || isApplyingPromo || isSubmitting) return;
    setIsApplyingPromo(true);
    setPromoError('');
    try {
      const quote = await validateCoupon(promoCode.trim(), discountedSubtotal);
      setPromoCode(quote.code);
      setCouponQuote({ ...quote, subtotal: discountedSubtotal });
    } catch (error) {
      setCouponQuote(null);
      setPromoError(error.response?.data?.error || 'Could not validate the promo code.');
    } finally {
      setIsApplyingPromo(false);
    }
  };

  const removePromo = () => {
    setPromoCode('');
    setCouponQuote(null);
    setPromoError('');
  };

  const reserveCartStock = useCallback(async () => {
    if (!pitorSessionReady || cart.length === 0 || isReserving) return;
    setIsReserving(true);
    setReservationError('');
    try {
      const result = await createReservation({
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
  }, [cart, isReserving, pitorSessionReady]);

  useEffect(() => {
    if (pitorSessionReady && cart.length > 0 && !initialReservationAttemptedRef.current) {
      initialReservationAttemptedRef.current = true;
      void reserveCartStock();
    }
  }, [cart.length, pitorSessionReady, reserveCartStock]);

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

  const recordSuccessfulPayment = async (order, gatewayResponse) => {
    const result = await retryPaymentVerification(() => verifyRazorpayPayment({
      order_id: order.id,
      razorpay_order_id: gatewayResponse.razorpay_order_id,
      razorpay_payment_id: gatewayResponse.razorpay_payment_id,
      razorpay_signature: gatewayResponse.razorpay_signature,
    }));
    if (result.order_status !== 'PAID') {
      throw new Error('Razorpay payment could not be verified.');
    }

    await completePaidOrder({
      ...order,
      status: result.order_status,
      razorpay_payment_id: result.razorpay_payment_id,
    });
  };

  const completePaidOrder = async (order) => {
    setPaymentOrder(order);
    setRazorpayOrder(null);
    setIsMockCheckoutOpen(false);
    setPaymentResponse(null);
    setPaymentError('');
    clearCart();
    try {
      if (await refreshData() === false) {
        setPaymentError('Your order is confirmed. Store availability could not be refreshed.');
      }
    } catch {
      setPaymentError('Your order is confirmed. Store availability could not be refreshed.');
    }
  };

  const verifyPayment = async (order, response) => {
    setIsProcessingPayment(true);
    setPaymentError('');
    try {
      await recordSuccessfulPayment(order, response);
    } catch (error) {
      setPaymentError(error.response?.data?.error || error.message || 'Could not verify the Razorpay payment.');
    } finally {
      setIsProcessingPayment(false);
    }
  };

  const launchLiveRazorpay = async (order, gatewayOrder) => {
    if (liveCheckoutRef.current) return;
    setPaymentError('');
    const scriptLoaded = await loadRazorpayCheckout();
    if (!scriptLoaded || !window.Razorpay) {
      throw new Error('Could not load Razorpay Checkout. Check your connection and try again.');
    }

    const checkout = new window.Razorpay({
      key: gatewayOrder.key_id,
      amount: gatewayOrder.amount,
      currency: gatewayOrder.currency,
      name: 'Pitor Store',
      description: `Order #${order.id}`,
      order_id: gatewayOrder.razorpay_order_id,
      prefill: {
        name: order.customer_name,
        email: order.customer_email,
      },
      theme: { color: '#1B4332' },
      modal: {
        ondismiss: () => {
          liveCheckoutRef.current = null;
          setIsLiveCheckoutOpen(false);
        },
      },
      handler: (response) => {
        liveCheckoutRef.current = null;
        setIsLiveCheckoutOpen(false);
        setPaymentResponse(response);
        void verifyPayment(order, response);
      },
    });
    liveCheckoutRef.current = checkout;
    setIsLiveCheckoutOpen(true);
    try {
      checkout.open();
    } catch (error) {
      liveCheckoutRef.current = null;
      setIsLiveCheckoutOpen(false);
      throw error;
    }
  };

  const prepareRazorpayPayment = async (order) => {
    setIsPreparingPayment(true);
    setPaymentError('');
    try {
      const gatewayOrder = await createRazorpayOrder(order.id, order.idempotency_key);
      if (
        !gatewayOrder.razorpay_order_id ||
        !gatewayOrder.key_id ||
        !Number.isInteger(gatewayOrder.amount) ||
        !['mock', 'live'].includes(gatewayOrder.mode)
      ) {
        throw new Error('The server returned invalid Razorpay order details.');
      }
      setRazorpayOrder(gatewayOrder);
      if (gatewayOrder.mode === 'mock') {
        setIsMockCheckoutOpen(true);
      } else {
        await launchLiveRazorpay(order, gatewayOrder);
      }
    } catch (error) {
      setPaymentError(
        error.response?.data?.error || error.message || 'Could not prepare Razorpay Checkout.',
      );
    } finally {
      setIsPreparingPayment(false);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!pitorSessionReady || cart.length === 0 || isSubmitting || isApplyingPromo || promoNeedsApplying || !reservationReady || !checkoutDelivery?.available) return;

    setIsSubmitting(true);
    setSubmitError('');
    try {
      const order = await createOrder(
        {
          coupon_code: appliedCoupon?.code,
          bundle_product_ids: bundles?.length ? bundles : undefined,
          customer_name: shippingAddress.fullName,
          customer_email: authUser.email,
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
      if (order.status === 'PAID') {
        await completePaidOrder(order);
      } else {
        setPaymentOrder(order);
        await prepareRazorpayPayment(order);
      }
    } catch (error) {
      if (error.response?.data?.code === 'COUPON_INVALID') {
        setCouponQuote(null);
        setPromoError(error.response.data.error);
        return;
      }
      const isOutOfStock = error.response?.status === 409;
      if (error.response?.data?.error?.includes('reservation expired')) {
        setReservationIds([]);
        setReservationExpiry(null);
        setRemainingSeconds(0);
      }
      setSubmitError(
        isOutOfStock
          ? error.response?.data?.error || 'One or more items are no longer available.'
          : 'We could not place your order. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleMockPayment = async (status) => {
    if (
      !paymentOrder ||
      !razorpayOrder ||
      isProcessingPayment ||
      paymentOrder.status !== 'PENDING'
    ) return;

    setIsProcessingPayment(true);
    setPaymentError('');
    try {
      const authorization = await authorizeMockRazorpayPayment(
        razorpayOrder.razorpay_order_id,
        status,
      );
      if (status === 'success') {
        setPaymentResponse(authorization);
        setIsMockCheckoutOpen(false);
        await recordSuccessfulPayment(paymentOrder, authorization);
      } else {
        if (authorization.order_status !== 'CANCELLED') {
          throw new Error('Could not cancel the failed payment.');
        }
        setPaymentOrder({ ...paymentOrder, status: authorization.order_status });
        setRazorpayOrder(null);
        setIsMockCheckoutOpen(false);
        try {
          if (await refreshData() === false) {
            setPaymentError('Stock was restored. Store availability could not be refreshed.');
          }
        } catch {
          setPaymentError('Stock was restored. Store availability could not be refreshed.');
        }
      }
    } catch (error) {
      setPaymentError(
        error.response?.data?.error || error.message || 'Could not process the Razorpay payment.',
      );
    } finally {
      setIsProcessingPayment(false);
    }
  };

  const retryCheckoutAfterFailure = () => {
    idempotencyKeyRef.current = null;
    setCouponQuote(null);
    setPaymentOrder(null);
    setRazorpayOrder(null);
    setPaymentError('');
    setReservationIds([]);
    setReservationExpiry(null);
    setRemainingSeconds(0);
    void reserveCartStock();
  };

  if (paymentOrder?.status === 'PAID') {
    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-16">
        <section className="rounded-2xl border border-warm bg-white p-5 text-center shadow-sm sm:p-12">
          <CheckCircle2 className="mx-auto h-16 w-16 text-green-500" />
          <p className="mt-5 text-sm font-semibold uppercase tracking-wide text-forest">
            Order received
          </p>
          <h1 className="font-serif mt-2 text-3xl font-bold text-ink">Thank you for your order!</h1>
          <p className="mt-3 text-gray-600">Order #{paymentOrder.id} is confirmed.</p>
          {paymentError && <p role="status" className="mt-3 text-sm text-gray-600">{paymentError}</p>}
          <div className="mx-auto mt-8 max-w-sm rounded-xl bg-gray-50 p-5 text-left">
            <div className="flex items-center justify-between gap-4">
              <span className="text-sm text-gray-500">Order status</span>
              <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-bold text-green-700">
                {paymentOrder.status}
              </span>
            </div>
            {paymentOrder.discount_amount > 0 && (
              <div className="mt-4 flex items-center justify-between gap-4 text-sm text-green-700">
                <span>Savings{paymentOrder.coupon_code && ` · ${paymentOrder.coupon_code} applied`}</span>
                <span>−{formatRupees(paymentOrder.discount_amount)}</span>
              </div>
            )}
            <div className="mt-4 flex items-center justify-between gap-4">
              <span className="text-sm text-gray-500">Delivery Fee</span>
              <span className="text-sm font-semibold text-ink">{paymentOrder.shipping_fee > 0 ? formatCompactRupees(paymentOrder.shipping_fee) : 'FREE'}</span>
            </div>
            <div className="mt-4 flex items-center justify-between gap-4">
              <span className="text-sm text-gray-500">Total Paid</span>
              <span className="font-bold text-ink">
                {formatRupees(paymentOrder.total_amount)}
              </span>
            </div>
            {paymentOrder.razorpay_payment_id && (
              <div className="mt-4 flex items-center justify-between gap-4">
                <span className="text-sm text-gray-500">Razorpay payment ID</span>
                <span className="break-all text-right text-sm font-semibold text-ink">
                  {paymentOrder.razorpay_payment_id}
                </span>
              </div>
            )}
          </div>
          <Link
            to="/"
            className="mt-8 inline-flex rounded-lg bg-forest px-5 py-3 font-semibold text-white hover:bg-forest-hover"
          >
            Continue Shopping
          </Link>
        </section>
      </main>
    );
  }

  if (paymentOrder) {
    const isPending = paymentOrder.status === 'PENDING';
    const isMockPayment = razorpayOrder?.mode === 'mock';
    return (
      <main className="mx-auto max-w-2xl px-4 py-16">
        <section
          aria-labelledby="razorpay-checkout-title"
          className="rounded-2xl border border-warm bg-white p-5 shadow-sm sm:p-10"
        >
          <div className="flex items-center gap-3">
            <CreditCard className="h-7 w-7 text-forest" />
            <h1 id="razorpay-checkout-title" className="font-serif text-2xl font-bold text-ink">
              Razorpay Checkout
            </h1>
          </div>
          <p className="mt-4 text-gray-600">
            Order <span className="font-semibold text-ink">#{paymentOrder.id}</span>
          </p>
          {isPending && <p className="mt-2 font-semibold text-ink">Total Payable {formatRupees(paymentOrder.total_amount)}</p>}
          <p className="mt-2 text-gray-700" aria-live="polite">
            Payment status:{' '}
            <span className={`font-bold ${isPending ? 'text-amber-700' : 'text-red-700'}`}>
              {paymentOrder.status}
            </span>
          </p>
          {paymentError && !isMockCheckoutOpen && (
            <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">
              {paymentError}
            </p>
          )}
          {isPending && (
            <div className="mt-7">
              {!razorpayOrder && (
                <div>
                  <p className="text-sm text-gray-600">
                    {isPreparingPayment ? 'Preparing secure payment…' : 'Payment setup is incomplete.'}
                  </p>
                  {!isPreparingPayment && (
                    <button
                      type="button"
                      onClick={() => void prepareRazorpayPayment(paymentOrder)}
                      className="mt-4 rounded-lg bg-forest px-5 py-3 font-semibold text-white hover:bg-forest-hover"
                    >
                      Retry Payment Setup
                    </button>
                  )}
                </div>
              )}
              {paymentResponse && (
                <div>
                  <p className="mb-3 text-sm text-gray-600">
                    {isProcessingPayment
                      ? 'Confirming your payment…'
                      : 'Check the status of the payment already submitted for this order.'}
                  </p>
                  <button
                    type="button"
                    disabled={isProcessingPayment}
                    onClick={() => void verifyPayment(paymentOrder, paymentResponse)}
                    className="rounded-lg bg-forest px-5 py-3 font-semibold text-white hover:bg-forest-hover disabled:opacity-60"
                  >
                    {isProcessingPayment ? 'Verifying payment…' : 'Retry verification'}
                  </button>
                </div>
              )}
              {razorpayOrder?.mode === 'live' && !isLiveCheckoutOpen && !paymentResponse && (
                <button
                  type="button"
                  disabled={isPreparingPayment || isProcessingPayment}
                  onClick={() => {
                    setIsPreparingPayment(true);
                    void launchLiveRazorpay(paymentOrder, razorpayOrder)
                      .catch((error) => setPaymentError(error.message || 'Could not open Razorpay Checkout.'))
                      .finally(() => setIsPreparingPayment(false));
                  }}
                  className="rounded-lg bg-forest px-5 py-3 font-semibold text-white hover:bg-forest-hover disabled:opacity-60"
                >
                  Open Razorpay Checkout
                </button>
              )}
              {isMockPayment && !isMockCheckoutOpen && !paymentResponse && (
                <button
                  type="button"
                  onClick={() => setIsMockCheckoutOpen(true)}
                  className="rounded-lg bg-forest px-5 py-3 font-semibold text-white hover:bg-forest-hover"
                >
                  Open mock checkout
                </button>
              )}
            </div>
          )}
          {paymentOrder.status === 'CANCELLED' && (
            <div className="mt-7">
              <p className="text-sm text-gray-600">The payment failed and the reserved stock was restored.</p>
              <button
                type="button"
                onClick={retryCheckoutAfterFailure}
                className="mt-4 rounded-lg bg-forest px-5 py-3 font-semibold text-white hover:bg-forest-hover"
              >
                Return to checkout
              </button>
            </div>
          )}
        </section>
        {isPending && isMockPayment && isMockCheckoutOpen && (
          <RazorpayMockModal
            order={{ id: paymentOrder.id, amount: razorpayOrder.amount }}
            isProcessing={isProcessingPayment}
            error={paymentError}
            onClose={() => setIsMockCheckoutOpen(false)}
            onSuccess={() => void handleMockPayment('success')}
            onFailure={() => void handleMockPayment('failed')}
          />
        )}
      </main>
    );
  }

  if (cart.length === 0) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="font-serif text-2xl font-bold text-ink">Nothing to check out yet</h1>
        <p className="mt-2 text-gray-600">Add items to your cart before placing an order.</p>
        <Link to="/" className="mt-6 inline-flex font-semibold text-forest hover:text-forest-hover">
          <ArrowLeft className="mr-2 h-5 w-5" />
          Return to shopping
        </Link>
      </main>
    );
  }

  return (
    <main className="commerce-page mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <Link to="/cart" className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-forest hover:text-forest-hover">
        <ArrowLeft className="h-4 w-4" />
        Back to cart
      </Link>
      <div className="mb-8">
        <p className="text-sm font-semibold uppercase tracking-wide text-forest">Secure checkout</p>
        <h1 className="font-serif mt-1 text-3xl font-bold text-ink">Complete your order</h1>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 items-start gap-5 xl:grid-cols-5 xl:gap-8">
        {submitError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 xl:col-span-5"
          >
            {submitError}
          </div>
        )}
        <div className="min-w-0 space-y-5 xl:col-span-3 xl:space-y-6">
          <section className="rounded-xl border border-warm bg-white p-5 sm:p-6">
            <h2 className="font-serif text-lg font-bold text-ink">Review your order</h2>
            <div className="mt-4 divide-y divide-gray-100">
              {cart.map((item) => (
                <div key={item.id} className="flex items-center gap-4 py-4 first:pt-0 last:pb-0">
                  <ProductImage src={item.image_url} className="h-16 w-16 shrink-0 rounded-lg" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-ink">{item.name}</p>
                    <p className="mt-1 text-sm text-gray-500">Quantity: {item.quantity}</p>
                  </div>
                  <p className="shrink-0 font-semibold text-ink">
                    {formatRupees(item.price * item.quantity)}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-warm bg-white p-5 sm:p-6">
            <h2 className="font-serif text-lg font-bold text-ink">Shipping address</h2>
            {showUseDeliveryLocation && (
              <button type="button" disabled={isSavingAddress} onClick={() => pickAddress(deliveryZone.addressId || '')} className="mt-3 text-sm font-semibold text-forest underline underline-offset-2">
                Use current delivery location
              </button>
            )}
            {authUser && deliveryAddresses.length > 0 && (
              <label className="mt-4 block text-sm font-medium text-gray-700">
                Saved addresses
                <select value={selectedAddressId} disabled={isSavingAddress} onChange={(event) => pickAddress(event.target.value)} className={`${inputClassName} mt-1.5`}>
                  <option value="">Enter a new address</option>
                  {deliveryAddresses.map((address) => (
                    <option key={address.id} value={address.id}>
                      {address.label}{address.is_default ? ' (default)' : ''} · {address.address_line}, {address.city} {address.pincode}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <fieldset disabled={isSavingAddress} className="mt-5 grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium text-gray-700">
                Full Name
                <input required autoComplete="name" name="fullName" value={shippingAddress.fullName} onChange={changeShippingAddress} className={`${inputClassName} mt-1.5`} />
              </label>
              <label className="text-sm font-medium text-gray-700">
                Email
                <input readOnly type="email" autoComplete="email" name="email" value={authUser?.email ?? ''} className={`${inputClassName} mt-1.5`} />
              </label>
              <label className="text-sm font-medium text-gray-700 sm:col-span-2">
                Address
                <input required autoComplete="street-address" name="address" value={shippingAddress.address} onChange={changeShippingAddress} className={`${inputClassName} mt-1.5`} />
              </label>
              <label className="text-sm font-medium text-gray-700">
                City
                <input required autoComplete="address-level2" name="city" value={shippingAddress.city} onChange={changeShippingAddress} className={`${inputClassName} mt-1.5`} />
              </label>
              <label className="text-sm font-medium text-gray-700">
                Postal Code
                <input required inputMode="numeric" pattern="[1-9][0-9]{5}" title="Enter a six-digit Indian pincode that starts with 1–9" autoComplete="postal-code" name="postalCode" value={shippingAddress.postalCode} onChange={changeShippingAddress} className={`${inputClassName} mt-1.5`} />
              </label>
              {authUser && (
                <label className="text-sm font-medium text-gray-700">
                  Phone <span className="font-normal text-stone-600">(for saved addresses)</span>
                  <input type="tel" autoComplete="tel" maxLength={20} name="phone" value={shippingAddress.phone} onChange={changeShippingAddress} className={`${inputClassName} mt-1.5`} />
                </label>
              )}
            </fieldset>
            {authUser && !selectedAddressId && (
              <div className="mt-4 flex flex-wrap items-end gap-3">
                <label className="text-sm font-medium text-gray-700">Address label
                  <select value={addressLabel} disabled={isSavingAddress} onChange={(event) => setAddressLabel(event.target.value)} className={`${inputClassName} mt-1.5`}>
                    <option>Home</option><option>Work</option><option>Other</option>
                  </select>
                </label>
                <label className="flex items-center gap-2 py-2 text-sm">
                  <input type="checkbox" checked={defaultAddress} disabled={isSavingAddress} onChange={(event) => setDefaultAddress(event.target.checked)} className="accent-forest" />
                  Make default
                </label>
                <button type="button" disabled={!pitorSessionReady || isLoadingAddresses || isSavingAddress} onClick={saveShippingAddress} className="rounded-lg border border-forest px-3 py-2 text-sm font-semibold text-forest hover:bg-blue-50 disabled:opacity-60">
                  {isSavingAddress ? 'Saving…' : 'Save address'}
                </button>
              </div>
            )}
            {addressError && <p role="alert" className="mt-3 text-sm text-red-700">{addressError}</p>}
            {addressNotice && <p role="status" className="mt-3 text-sm font-medium text-forest">{addressNotice}</p>}
          </section>
        </div>

        <aside className="min-w-0 rounded-xl border border-warm bg-white p-5 sm:p-6 xl:col-span-2">
          <div className="flex items-center gap-2">
            <CreditCard className="h-5 w-5 text-forest" />
            <h2 className="font-serif text-lg font-bold text-ink">Payment Details</h2>
          </div>
          <div className="mt-4 rounded-lg border border-blue-100 bg-blue-50 px-4 py-3">
            <p className="text-sm font-semibold text-blue-900">
              {reservedUntil ? `Stock reserved for ${reservedUntil}` : 'Stock reservation'}
            </p>
            <p className="mt-1 text-sm text-blue-800">
              {!pitorSessionReady ? 'Stock reservation starts when your Pitor account connects.' : isReserving ? 'Securing items…' : `Reservation expires in ${countdown}`}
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
          <div className="mt-5">
            <label htmlFor="promo-code" className="text-sm font-medium text-gray-700">Promo Code</label>
            <div className="mt-1.5 flex gap-2">
              <input
                id="promo-code"
                value={promoCode}
                maxLength={50}
                autoCapitalize="characters"
                spellCheck={false}
                disabled={isApplyingPromo || isSubmitting}
                onChange={(event) => {
                  setPromoCode(event.target.value);
                  setCouponQuote(null);
                  setPromoError('');
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    if (!appliedCoupon) void applyPromo();
                  }
                }}
                className={inputClassName}
              />
              <button
                type="button"
                disabled={!pitorSessionReady || isApplyingPromo || isSubmitting || !promoCode.trim() || Boolean(appliedCoupon)}
                onClick={() => void applyPromo()}
                className="shrink-0 rounded-lg border border-blue-200 px-3 text-sm font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50 sm:px-4"
              >
                {isApplyingPromo ? 'Applying…' : 'Apply'}
              </button>
            </div>
            {promoError && <p role="alert" className="mt-2 text-sm text-red-700">{promoError}</p>}
            {couponQuote && !appliedCoupon && (
              <p role="status" className="mt-2 text-sm text-gray-600">Your subtotal changed. Apply the promo code again.</p>
            )}
            {promoCode.trim() && (
              <button
                type="button"
                disabled={isApplyingPromo || isSubmitting}
                onClick={removePromo}
                className="mt-2 text-sm font-medium text-gray-600 underline hover:text-ink"
              >
                Remove promo code
              </button>
            )}
          </div>

          <div className="mt-6 border-t border-warm pt-5">
            <OrderTotals subtotal={subtotal} bundleSavings={bundleSavings} coupon={appliedCoupon} shippingFee={shippingFee} total={total} />
            <div className="mt-4" role="status">
              {checkoutDelivery?.available && <DeliveryDetails location={checkoutDelivery} />}
              {checkingDelivery && <p className="text-sm text-stone-600">Checking delivery availability…</p>}
              {checkoutDelivery && !checkoutDelivery.available && <p className="text-sm text-red-700">{checkoutDelivery.message}</p>}
            </div>
            {checkoutDelivery?.retryable && (
              <button type="button" onClick={() => { setDeliveryLookup(null); setDeliveryRetry((attempt) => attempt + 1); }} className="mt-1 text-sm font-semibold text-forest underline">
                Retry pincode check
              </button>
            )}
          </div>
          <OrderActionBar total={total}>
            <button
              type="submit"
              disabled={!pitorSessionReady || isSubmitting || isReserving || isApplyingPromo || promoNeedsApplying || !reservationReady || !checkoutDelivery?.available}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-forest px-2 py-2.5 text-center text-sm font-semibold text-white transition hover:bg-forest-hover disabled:cursor-not-allowed disabled:opacity-70 sm:text-base"
            >
              <LockKeyhole className="size-4 shrink-0" aria-hidden="true" />
              {isSubmitting ? 'Placing order…' : isReserving ? 'Reserving stock…' : total === 0 ? 'Place Order' : 'Pay & Place Order'}
            </button>
          </OrderActionBar>
          <p className="mt-3 text-center text-xs text-gray-500">Your payment information is handled securely.</p>
        </aside>
      </form>
    </main>
  );
}
