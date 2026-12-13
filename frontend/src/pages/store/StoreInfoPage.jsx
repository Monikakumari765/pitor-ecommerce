import { useEffect, useRef } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { returnWindowDays, storefrontInfoTitles } from '../../data/storefrontInfo';
import { bundleDiscountPercent, bundleSize } from '../../utils/bundle';
import { formatCompactRupees } from '../../utils/currency';
import {
  expressDeliveryWindow,
  expressHubDistricts,
  FREE_SHIPPING_THRESHOLD,
  STANDARD_SHIPPING_FEE,
  standardDeliveryWindow,
} from '../../utils/deliveryService';

const freeShipping = formatCompactRupees(FREE_SHIPPING_THRESHOLD);
const standardShippingFee = formatCompactRupees(STANDARD_SHIPPING_FEE);
const textLink = 'font-semibold text-forest underline decoration-gold underline-offset-4 hover:text-forest-hover';

function AboutPitor() {
  return (
    <>
      <p>Thoughtful craftsmanship, everyday utility, and mindful living guide what we bring to Pitor. The catalogue brings together wardrobe staples, everyday carry, pieces for the home, and personal care essentials.</p>
      <p>Explore product descriptions, materials, and care notes to find pieces that fit your routine.</p>
    </>
  );
}

function ShippingInfo({ onChooseLocation }) {
  return (
    <>
      <section>
        <h2>Delivery by pincode</h2>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="rounded-store border border-warm bg-cream p-4">
            <dt className="font-semibold text-forest">Express Hubs</dt>
            <dd>{expressDeliveryWindow} in {expressHubDistricts.join(' and ')}.</dd>
          </div>
          <div className="rounded-store border border-warm bg-cream p-4">
            <dt className="font-semibold text-forest">Standard delivery</dt>
            <dd>{standardDeliveryWindow} for other verified Indian pincodes.</dd>
          </div>
        </dl>
      </section>
      <section>
        <h2>Free shipping from {freeShipping}</h2>
        <p>Shipping is free when your merchandise subtotal reaches {freeShipping} before discounts. Orders below that threshold have a {standardShippingFee} delivery fee. Your cart shows the delivery fee before payment.</p>
      </section>
      <button type="button" className={textLink} aria-haspopup="dialog" onClick={onChooseLocation}>Check your delivery pincode</button>
    </>
  );
}

function ReturnsInfo() {
  return (
    <>
      <p>The window for requesting a doorstep return or exchange is {returnWindowDays} days from delivery.</p>
      <p>Have your order number, delivery date, and item details handy when arranging a doorstep pickup. You can find the order and its items in your Pitor account.</p>
      <Link className={textLink} to="/orders">View your orders</Link>
    </>
  );
}

function StoreFaq({ onRequestProduct }) {
  return (
    <div className="divide-y divide-warm">
      <details className="py-2">
        <summary className="cursor-pointer font-semibold text-forest">How do I check delivery for my address?</summary>
        <p className="pb-3">Use the pincode checker on the <Link className={textLink} to="/info/shipping">shipping and delivery page</Link> to see your delivery estimate.</p>
      </details>
      <details className="py-2">
        <summary className="cursor-pointer font-semibold text-forest">How do bundle savings work?</summary>
        <p className="pb-3">Choose {bundleSize} items in the <Link className={textLink} to="/bundles">Bundle Builder</Link> to save {bundleDiscountPercent}% on the bundle.</p>
      </details>
      <details className="py-2">
        <summary className="cursor-pointer font-semibold text-forest">Where can I track an order?</summary>
        <p className="pb-3">Sign in and open <Link className={textLink} to="/orders">My Orders</Link> to see your order history and status.</p>
      </details>
      <details className="py-2">
        <summary className="cursor-pointer font-semibold text-forest">What if I can’t find an item?</summary>
        <p className="pb-3">Send us the product details using <button type="button" className={textLink} aria-haspopup="dialog" onClick={() => onRequestProduct()}>Request a Product</button>. You can check its status in <Link className={textLink} to="/account/product-requests">My Product Requests</Link>.</p>
      </details>
    </div>
  );
}

function PrivacyInfo() {
  return (
    <section>
      <h2>How Pitor uses your information</h2>
      <p>Pitor uses the account and contact details you provide for sign-in, orders, and product requests. Delivery details are used to fulfil orders. The delivery checker sends your pincode to the Postal PIN Code API to determine the service tier.</p>
      <p>Your browser stores shopping preferences, including saved items and recent searches. You can clear recent searches from the search dropdown and manage your saved items from your wishlist.</p>
    </section>
  );
}

function TermsInfo() {
  return (
    <section>
      <h2>Orders and payments</h2>
      <p>Product prices are displayed in Indian rupees. Availability, discounts, and delivery charges are reflected in the order summary. Review the items, delivery address, and payable total before placing your order.</p>
      <p>Live online payments are handled through Razorpay Checkout. Use <Link className={textLink} to="/orders">My Orders</Link> to check order status and read the <Link className={textLink} to="/info/returns">returns and exchanges page</Link> for the return window.</p>
    </section>
  );
}

export default function StoreInfoPage({ onChooseLocation, onRequestProduct }) {
  const { topic } = useParams();
  const combinedPolicies = topic === 'privacy-and-terms';
  const knownTopic = Object.hasOwn(storefrontInfoTitles, topic);
  const title = combinedPolicies ? 'Privacy Policy & Terms of Service' : knownTopic ? storefrontInfoTitles[topic] : 'Page not found';
  const headingRef = useRef(null);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = `${title} | Pitor`;
    window.scrollTo(0, 0);
    headingRef.current?.focus({ preventScroll: true });
    return () => { document.title = previousTitle; };
  }, [topic, title]);

  return (
    <main className="mx-auto max-w-4xl px-4 pb-16 pt-8 sm:px-6 sm:pt-12 lg:px-8" aria-labelledby="store-info-title">
      <h1 ref={headingRef} tabIndex={-1} id="store-info-title" className="store-heading font-serif">{title}</h1>
      <div className="mt-5 space-y-5 rounded-store border border-warm bg-paper p-4 text-sm leading-relaxed text-ink sm:p-8 sm:text-base [&_h2]:mb-2 [&_h2]:font-serif [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-forest [&_p+p]:mt-3">
        {topic === 'about' && <AboutPitor />}
        {topic === 'shipping' && <ShippingInfo onChooseLocation={onChooseLocation} />}
        {topic === 'returns' && <ReturnsInfo />}
        {topic === 'faq' && <StoreFaq onRequestProduct={onRequestProduct} />}
        {(topic === 'privacy' || combinedPolicies) && <PrivacyInfo />}
        {(topic === 'terms' || combinedPolicies) && <TermsInfo />}
        {!knownTopic && !combinedPolicies && <p>Browse the catalogue or choose a service page from the footer.</p>}
      </div>
      <Link to="/#catalog" state={{ resetCatalogSearch: true }} className={`mt-5 inline-flex items-center gap-2 ${textLink}`}>
        <ArrowLeft className="size-4" aria-hidden="true" /> Browse the catalogue
      </Link>
    </main>
  );
}
