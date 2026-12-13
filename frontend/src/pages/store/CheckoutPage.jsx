import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, CreditCard, LockKeyhole } from 'lucide-react';
import OrderTotals from '../../components/OrderTotals';
import OrderActionBar from '../../components/OrderActionBar';
import ProductImage from '../../components/ProductImage';
import RazorpayMockModal from '../../components/RazorpayMockModal';
import DeliveryDetails from '../../components/location/DeliveryDetails';
import {
  createOrder,
  fetchAddresses,
  saveAddress,
  validateCoupon,
} from '../../services/api';
import { createMockOrder, verifyMockPayment } from '../../services/mockRazorpay';
import { recordCheckoutOrder, saveCheckoutOrder } from '../../utils/checkoutOrders';
import { addressLine } from '../../utils/deliveryLocation';
import { cartTotals } from '../../utils/bundle';
import { formatRupees } from '../../utils/currency';
import {
  checkDelivery, expressDeliveryWindow, getDeliveryEstimate, getShippingFee, indianPincode, standardDeliveryWindow,
} from '../../utils/deliveryService';

const inputClassName =
  'w-full min-w-0 rounded-lg border border-gray-300 px-3 py-2.5 text-sm text-ink outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100';

const shippingFields = [
  { name: 'fullName', label: 'Full Name', autoComplete: 'name', missing: 'Enter your full name.' },
  { name: 'email', label: 'Email', type: 'email', autoComplete: 'email', missing: 'Enter your email address.' },
  { name: 'address', label: 'Address', autoComplete: 'street-address', missing: 'Enter your street address.' },
  { name: 'city', label: 'City', autoComplete: 'address-level2', missing: 'Enter your city.' },
  { name: 'postalCode', label: 'Postal Code', inputMode: 'numeric', autoComplete: 'postal-code', missing: 'Enter your postal code.' },
];

export default function CheckoutPage({
  cart = [],
  bundles,
  authUser,
  accountScope,
  deliveryZone,
  localDeliveryAddresses = [],
  clearCart,
  notify,
}) {
  const navigate = useNavigate();
  const currentDeliveryAddress = deliveryZone?.street ? addressLine(deliveryZone) : '';
  const [shippingAddress, setShippingAddress] = useState({
    fullName: null,
    email: null,
    phone: '',
    address: currentDeliveryAddress,
    city: deliveryZone?.city ?? '',
    postalCode: deliveryZone?.pincode ?? '',
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const fullName = shippingAddress.fullName ?? (authUser?.displayName || authUser?.name || '');
  const email = shippingAddress.email ?? (authUser?.email || '');
  const isAuthenticated = Boolean(authUser);
  const addressAccount = authUser?.email;
  const [savedAddressBook, setSavedAddressBook] = useState(null);
  const activeAddressBook = addressAccount && savedAddressBook?.email === addressAccount ? savedAddressBook : null;
  const savedAddresses = activeAddressBook?.addresses ?? [];
  const [selectedAddressId, setSelectedAddressId] = useState(deliveryZone?.addressId || '');
  const [addressLabel, setAddressLabel] = useState('Home');
  const [defaultAddress, setDefaultAddress] = useState(false);
  const [isSavingAddress, setIsSavingAddress] = useState(false);
  const [addressError, setAddressError] = useState('');
  const [addressNotice, setAddressNotice] = useState('');
  const [deliveryLookup, setDeliveryLookup] = useState(null);
  const [deliveryRetry, setDeliveryRetry] = useState(0);
  const [previousDeliveryZone, setPreviousDeliveryZone] = useState(deliveryZone);
  const postalCode = shippingAddress.postalCode.trim();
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
    if (!addressAccount) return;
    const controller = new AbortController();
    fetchAddresses(controller.signal).then((addresses) => {
      if (!controller.signal.aborted) setSavedAddressBook({ email: addressAccount, addresses: addresses ?? [] });
    }).catch(() => {
      if (!controller.signal.aborted) {
        setSavedAddressBook({ email: addressAccount, addresses: [] });
        setAddressError('Could not load saved addresses.');
      }
    });
    return () => controller.abort();
  }, [addressAccount]);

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
    setFieldErrors({});
    setSubmitError('');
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
    setFieldErrors((current) => ({ ...current, [name]: undefined }));
    setSubmitError('');
    setShippingAddress((current) => ({ ...current, [name]: value }));
  }

  async function saveShippingAddress() {
    if (!activeAddressBook || isSavingAddress) return;
    setIsSavingAddress(true);
    setAddressError('');
    setAddressNotice('');
    try {
      const address = await saveAddress({
        label: addressLabel,
        full_name: fullName,
        phone: shippingAddress.phone,
        address_line: shippingAddress.address,
        city: shippingAddress.city,
        pincode: shippingAddress.postalCode,
        is_default: defaultAddress,
      });
      const updated = [
        address,
        ...savedAddresses.map((item) => address.is_default ? { ...item, is_default: false } : item),
      ].sort((first, second) => Number(second.is_default) - Number(first.is_default) || second.id - first.id);
      setSavedAddressBook({ email: addressAccount, addresses: updated });
      setSelectedAddressId(String(address.id));
      setDefaultAddress(false);
      setAddressNotice('Address saved.');
    } catch (error) {
      setAddressError(error.response?.data?.error || 'Could not save your address.');
    } finally {
      setIsSavingAddress(false);
    }
  }

  const [mockCheckout, setMockCheckout] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState('online');
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [couponQuote, setCouponQuote] = useState(null);
  const [promoError, setPromoError] = useState('');
  const [isApplyingPromo, setIsApplyingPromo] = useState(false);
  const submissionInProgress = useRef(false);
  const paymentInProgress = useRef(false);

  const { subtotal, bundleSavings, total: discountedSubtotal } = cartTotals(cart, bundles);
  const appliedCoupon = couponQuote?.subtotal === discountedSubtotal ? couponQuote : null;
  const shippingFee = getShippingFee(subtotal);
  const total = (appliedCoupon?.final_total ?? discountedSubtotal) + shippingFee;
  const promoNeedsApplying = Boolean(promoCode.trim() && !appliedCoupon);

  const applyPromo = async () => {
    if (!isAuthenticated || !promoCode.trim() || isApplyingPromo || isSubmitting) return;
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

  const codAvailable = Boolean(checkoutDelivery?.available && checkoutDelivery.codAvailable !== false);

  function completeOrder(completed) {
    clearCart();
    navigate(`/order-confirmation/${encodeURIComponent(completed.id)}`, { replace: true, state: { order: completed } });
  }

  async function syncCashOnDeliveryOrder(order, payload) {
    try {
      const remoteOrder = await createOrder(payload, order.id, { accountScope: accountScope || 'guest' });
      if (remoteOrder?.status === 'CONFIRMED' && remoteOrder.id != null) {
        saveCheckoutOrder({ ...order, server_order_id: remoteOrder.id });
      }
    } catch {
      // The local order remains available if the server session or route is unavailable.
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submissionInProgress.current || mockCheckout || cart.length === 0) return;

    const form = event.currentTarget;
    const shipping = { ...shippingAddress, fullName: fullName.trim(), email: email.trim() };
    const errors = {};
    for (const field of shippingFields) {
      if (!shipping[field.name].trim()) errors[field.name] = field.missing;
    }
    if (shipping.email && form.elements.namedItem('email').validity.typeMismatch) {
      errors.email = 'Enter a valid email address.';
    }
    if (postalCode && !indianPincode.test(postalCode)) {
      errors.postalCode = 'Enter a valid six-digit Indian pincode.';
    } else if (checkoutDelivery && !checkoutDelivery.available && !checkoutDelivery.retryable) {
      errors.postalCode = checkoutDelivery.message;
    }

    setFieldErrors(errors);
    const firstInvalid = Object.keys(errors)[0];
    if (firstInvalid) {
      const message = 'Check the highlighted shipping details to continue.';
      setSubmitError(message);
      notify(message);
      form.elements.namedItem(firstInvalid)?.focus();
      return;
    }
    if (paymentMethod === 'cod' && !codAvailable) {
      const message = checkingDelivery
        ? 'Wait for delivery availability to be checked before placing a COD order.'
        : 'Cash on delivery is unavailable for this postal code. Choose online payment or update your postal code.';
      setSubmitError(message);
      return;
    }
    if (isApplyingPromo || promoNeedsApplying) {
      setSubmitError(isApplyingPromo ? 'Wait for your promo code to finish applying.' : 'Apply or remove your promo code to continue.');
      return;
    }

    submissionInProgress.current = true;
    setIsSubmitting(true);
    setSubmitError('');
    setPaymentError('');
    try {
      const customer = { name: shipping.fullName, email: shipping.email, phone: shipping.phone.trim() };
      const ownerEmail = authUser?.email || customer.email;
      const firebaseUid = authUser?.provider === 'google' ? authUser.uid : undefined;
      const address = {
        address: shipping.address.trim(), city: shipping.city.trim(), postal_code: postalCode, phone: customer.phone,
        email: customer.email.toLowerCase() !== ownerEmail.toLowerCase() ? customer.email : undefined,
      };
      const items = cart.map((item) => ({
        product_id: item.id,
        product_name: item.name,
        sku: item.sku,
        image_url: item.image_url,
        quantity: item.quantity,
        unit_price: item.price,
      }));
      const delivery = checkoutDelivery?.available ? checkoutDelivery : getDeliveryEstimate(address.city);
      const orderDetails = {
        local_only: true,
        guest_checkout: !isAuthenticated,
        items,
        customer_name: customer.name,
        customer_email: ownerEmail,
        firebaseUid,
        delivery_address: address,
        delivery_eta: delivery.expressAvailable ? expressDeliveryWindow : standardDeliveryWindow,
        delivery_tier: delivery.badge,
        total_amount: total,
        shipping_fee: shippingFee,
      };
      const orderPayload = {
        coupon_code: appliedCoupon?.code,
        bundle_product_ids: bundles?.length ? bundles : undefined,
        customer_name: customer.name,
        customer_email: ownerEmail,
        firebaseUid,
        shipping_address: address,
        delivery_eta: orderDetails.delivery_eta,
        items: items.map(({ product_id, quantity }) => ({ product_id, quantity })),
      };

      if (paymentMethod === 'cod') {
        const order = recordCheckoutOrder({
          ...orderDetails,
          id: `order_PitorCOD${crypto.randomUUID()}`,
          status: 'CONFIRMED',
          payment_method: 'cod',
        });
        completeOrder(order);
        void syncCashOnDeliveryOrder(order, { ...orderPayload, payment_method: 'cod' });
      } else {
        const gateway = createMockOrder({
          amount: Math.round(total * 100), customer, items, address, accountScope: accountScope || 'guest',
        });
        setMockCheckout({ gateway, orderPayload, order: { ...orderDetails, id: gateway.razorpay_order_id } });
      }
    } catch (error) {
      setSubmitError(error.message || 'Could not start checkout. Please try again.');
    } finally {
      submissionInProgress.current = false;
      setIsSubmitting(false);
    }
  }

  async function handleMockPayment(method, status) {
    if (!mockCheckout || paymentInProgress.current) return;
    paymentInProgress.current = true;
    setIsProcessingPayment(true);
    setPaymentError('');
    try {
      const completed = await verifyMockPayment({
        razorpay_order_id: mockCheckout.gateway.razorpay_order_id,
        method,
        status,
        gateway: mockCheckout.gateway,
        order: mockCheckout.order,
        orderPayload: mockCheckout.orderPayload,
      });
      completeOrder(completed);
    } catch (error) {
      setPaymentError(error.message || 'Could not verify this test payment.');
    } finally {
      paymentInProgress.current = false;
      setIsProcessingPayment(false);
    }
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

      <form noValidate onSubmit={handleSubmit} className="grid grid-cols-1 items-start gap-5 xl:grid-cols-5 xl:gap-8">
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
              {shippingFields.map(({ name, label, type = 'text', inputMode, autoComplete }) => {
                const error = fieldErrors[name];
                const fieldId = `checkout-${name}`;
                return (
                  <div key={name} className={`text-sm font-medium text-gray-700 ${name === 'address' ? 'sm:col-span-2' : ''}`}>
                    <label htmlFor={fieldId}>{label}</label>
                    <input
                      required
                      id={fieldId}
                      name={name}
                      type={type}
                      inputMode={inputMode}
                      autoComplete={autoComplete}
                      value={name === 'email' ? email : name === 'fullName' ? fullName : shippingAddress[name]}
                      onChange={changeShippingAddress}
                      aria-invalid={Boolean(error)}
                      aria-describedby={error ? `${fieldId}-error` : undefined}
                      className={`${inputClassName} mt-1.5 aria-invalid:border-red-600 aria-invalid:focus:ring-red-100`}
                    />
                    {error && <span id={`${fieldId}-error`} className="mt-1 block text-red-700">{error}</span>}
                  </div>
                );
              })}
              <label className="text-sm font-medium text-gray-700">
                Phone <span className="font-normal text-stone-600">(optional)</span>
                <input type="tel" autoComplete="tel" maxLength={20} name="phone" value={shippingAddress.phone} onChange={changeShippingAddress} className={`${inputClassName} mt-1.5`} />
              </label>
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
                <button type="button" disabled={!activeAddressBook || isSavingAddress} onClick={saveShippingAddress} className="rounded-lg border border-forest px-3 py-2 text-sm font-semibold text-forest hover:bg-blue-50 disabled:opacity-60">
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
          <div className="mt-5">
            <label htmlFor="promo-code" className="text-sm font-medium text-gray-700">Promo Code</label>
            <div className="mt-1.5 flex gap-2">
              <input
                id="promo-code"
                value={promoCode}
                maxLength={50}
                autoCapitalize="characters"
                spellCheck={false}
                disabled={!isAuthenticated || isApplyingPromo || isSubmitting}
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
                disabled={!isAuthenticated || isApplyingPromo || isSubmitting || !promoCode.trim() || Boolean(appliedCoupon)}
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
          <fieldset disabled={isSubmitting} className="mt-5 space-y-2">
            <legend className="mb-2 text-sm font-semibold">Payment method</legend>
            <label className={`flex cursor-pointer items-center gap-2 rounded-lg border p-3 text-sm ${paymentMethod === 'online' ? 'border-forest bg-cream' : 'border-warm'}`}>
              <input type="radio" name="paymentMethod" checked={paymentMethod === 'online'} onChange={() => { setPaymentMethod('online'); setSubmitError(''); }} className="accent-forest" />
              Pay Online (Razorpay — UPI / Card / Netbanking)
            </label>
            <label className={`flex flex-wrap items-center gap-2 rounded-lg border p-3 text-sm ${paymentMethod === 'cod' ? 'border-forest bg-cream' : 'border-warm'} ${codAvailable ? 'cursor-pointer' : 'opacity-60'}`}>
              <input type="radio" name="paymentMethod" checked={paymentMethod === 'cod'} onChange={() => { setPaymentMethod('cod'); setSubmitError(''); }} disabled={!codAvailable} aria-describedby={codAvailable ? undefined : 'checkout-cod-availability'} className="accent-forest" />
              Cash on Delivery (COD)
              {codAvailable && <span className="rounded-full bg-cream px-2 py-0.5 text-xs text-forest">₹0 fee</span>}
            </label>
            {!codAvailable && (
              <p id="checkout-cod-availability" className="text-xs text-stone-600">
                {checkingDelivery ? 'Checking COD availability…' : 'COD requires a verified, eligible postal code.'}
              </p>
            )}
          </fieldset>
          <OrderActionBar total={total} error={submitError}>
            <button
              type="submit"
              disabled={isSubmitting}
              aria-busy={isSubmitting}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-forest px-2 py-2.5 text-center text-sm font-semibold text-white transition hover:bg-forest-hover disabled:cursor-wait disabled:opacity-70 sm:text-base"
            >
              <LockKeyhole className="size-4 shrink-0" aria-hidden="true" />
              {isSubmitting ? 'Processing...' : paymentMethod === 'cod' ? 'Place Order' : `Pay ${formatRupees(total)}`}
            </button>
          </OrderActionBar>
        </aside>
      </form>
      {mockCheckout && (
        <RazorpayMockModal
          order={mockCheckout.gateway}
          isProcessing={isProcessingPayment}
          error={paymentError}
          onClose={() => setMockCheckout(null)}
          onSubmit={handleMockPayment}
        />
      )}
    </main>
  );
}
