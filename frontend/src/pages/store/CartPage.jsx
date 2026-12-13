import { Link } from 'react-router-dom';
import { Trash2, ShoppingBag, ArrowLeft } from 'lucide-react';
import DeliveryProgress from '../../components/DeliveryProgress';
import OrderTotals from '../../components/OrderTotals';
import OrderActionBar from '../../components/OrderActionBar';
import ProductImage from '../../components/ProductImage';
import QuantityStepper from '../../components/QuantityStepper';
import { cartTotals } from '../../utils/bundle';
import { formatRupees } from '../../utils/currency';
import { getShippingFee } from '../../utils/deliveryService';

export default function CartPage({ cart = [], bundles, updateQuantity, removeFromCart, deliveryZone, onChooseLocation }) {
  const { subtotal, bundleSavings, total } = cartTotals(cart, bundles);
  const shippingFee = getShippingFee(subtotal);
  const payable = total + shippingFee;

  return (
    <main className={`mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 ${cart.length ? 'commerce-page' : ''}`}>
      <Link to="/" className="inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:text-blue-700 mb-6">
        <ArrowLeft className="w-4 h-4" />
        Continue Shopping
      </Link>

      <div className="mb-6">
        <DeliveryProgress subtotal={subtotal} zone={deliveryZone} onChooseLocation={onChooseLocation} />
      </div>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3 xl:gap-8">
        {cart.length === 0 ? (
          <div className="rounded-2xl border border-gray-200 px-4 py-12 text-center xl:col-span-2 xl:py-20">
            <ShoppingBag className="w-12 h-12 text-gray-300 mx-auto mb-4" />
            <h1 className="text-2xl font-bold text-gray-900">Your cart is empty</h1>
            <p className="text-gray-500 mt-2">Browse our products and add something you love.</p>
            <Link to="/" className="inline-block mt-6 bg-blue-600 text-white px-5 py-2.5 rounded-lg font-semibold">
              Start Shopping
            </Link>
          </div>
        ) : (
          <section className="min-w-0 space-y-4 xl:col-span-2">
            {cart.map((item) => (
              <article key={item.id} className="grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-3 rounded-xl border border-gray-200 bg-white p-3 md:grid-cols-[5rem_minmax(0,1fr)_auto] md:gap-4 md:p-4">
                <ProductImage src={item.image_url} className="size-16 rounded-lg md:size-20" />
                <div className="min-w-0 [overflow-wrap:anywhere]">
                  <p className="text-xs text-gray-500">{item.category}</p>
                  <h2 className="font-semibold text-gray-900">{item.name}</h2>
                  <p className="text-sm font-bold text-gray-900 mt-1">{formatRupees(item.price)}</p>
                </div>
                <div className="col-start-2 flex flex-wrap items-center gap-2 md:col-start-auto">
                  <QuantityStepper name={item.name} quantity={item.quantity} stock={item.available_stock} onChange={(quantity) => updateQuantity(item.id, quantity)} className="w-28" />
                  <button
                    type="button"
                    onClick={() => removeFromCart(item.id)}
                    className="grid size-11 place-items-center rounded-store text-gray-500 hover:bg-cream hover:text-red-600"
                    aria-label={`Remove ${item.name}`}
                  >
                    <Trash2 className="size-5" aria-hidden="true" />
                  </button>
                </div>
              </article>
            ))}
          </section>
        )}

        <aside className="h-fit min-w-0 rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
          <h2 className="text-xl font-bold text-gray-900 mb-6">Order Summary</h2>
          <OrderTotals subtotal={subtotal} bundleSavings={bundleSavings} shippingFee={shippingFee} total={payable} />
          {cart.length > 0 && (
            <OrderActionBar total={payable}>
              <Link to="/checkout" onClick={() => window.scrollTo(0, 0)} className="flex min-h-11 w-full items-center justify-center rounded-lg bg-forest px-2 py-2.5 text-center text-sm font-semibold text-white hover:bg-forest-hover sm:text-base">
                Proceed to Checkout
              </Link>
            </OrderActionBar>
          )}
        </aside>
      </div>
    </main>
  );
}
