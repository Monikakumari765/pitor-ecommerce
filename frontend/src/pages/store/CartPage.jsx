import { Link } from 'react-router-dom';
import { Minus, Plus, Trash2, ShoppingBag, ArrowLeft } from 'lucide-react';
import DeliveryProgress from '../../components/DeliveryProgress';
import ProductImage from '../../components/ProductImage';
import { cartTotals } from '../../utils/bundle';
import { formatRupees } from '../../utils/currency';

export default function CartPage({ cart = [], bundles, updateQuantity, removeFromCart, deliveryZone, onChooseLocation }) {
  const { subtotal, bundleSavings, total } = cartTotals(cart, bundles);

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <Link to="/" className="inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:text-blue-700 mb-6">
        <ArrowLeft className="w-4 h-4" />
        Continue Shopping
      </Link>

      {cart.length === 0 ? (
        <div className="border border-gray-200 rounded-2xl py-20 text-center">
          <ShoppingBag className="w-12 h-12 text-gray-300 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-gray-900">Your cart is empty</h1>
          <p className="text-gray-500 mt-2">Browse our products and add something you love.</p>
          <Link
            to="/"
            className="inline-block mt-6 bg-blue-600 text-white px-5 py-2.5 rounded-lg font-semibold"
          >
            Start Shopping
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <section className="lg:col-span-2 space-y-4">
            {cart.map((item) => (
              <article key={item.id} className="bg-white border border-gray-200 rounded-xl p-4 flex items-center gap-4">
                <ProductImage src={item.image_url} className="h-20 w-20 shrink-0 rounded-lg" />
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-gray-500">{item.category}</p>
                  <h2 className="font-semibold text-gray-900">{item.name}</h2>
                  <p className="text-sm font-bold text-gray-900 mt-1">{formatRupees(item.price)}</p>
                </div>
                <div className="flex items-center border border-gray-300 rounded-lg">
                  <button
                    type="button"
                    onClick={() => updateQuantity(item.id, item.quantity - 1)}
                    className="p-2 hover:bg-gray-50"
                    aria-label={`Decrease ${item.name} quantity`}
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="w-8 text-center text-sm font-semibold">{item.quantity}</span>
                  <button
                    type="button"
                    onClick={() => updateQuantity(item.id, item.quantity + 1)}
                    className="p-2 hover:bg-gray-50"
                    aria-label={`Increase ${item.name} quantity`}
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => removeFromCart(item.id)}
                  className="text-gray-400 hover:text-red-600 p-2"
                  aria-label={`Remove ${item.name}`}
                >
                  <Trash2 className="w-5 h-5" />
                </button>
              </article>
            ))}
          </section>

          <aside className="bg-white border border-gray-200 rounded-xl p-6 h-fit">
            <h2 className="text-xl font-bold text-gray-900 mb-6">Order Summary</h2>
            <div className="mb-4">
              <DeliveryProgress subtotal={subtotal} zone={deliveryZone} onChooseLocation={onChooseLocation} />
            </div>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between text-gray-600">
                <span>Subtotal</span>
                <span>{formatRupees(subtotal)}</span>
              </div>
              {bundleSavings > 0 && (
                <div className="flex justify-between gap-3 font-semibold text-forest">
                  <span>Bundle savings</span><span>−{formatRupees(bundleSavings)}</span>
                </div>
              )}
              <div className="border-t border-gray-200 pt-3 flex justify-between font-bold text-gray-900 text-base">
                <span>Total</span>
                <span>{formatRupees(total)}</span>
              </div>
            </div>
            <Link
              to="/checkout"
              className="mt-6 block w-full rounded-lg bg-forest py-3 text-center font-semibold text-white hover:bg-forest-hover"
            >
              Proceed to Checkout
            </Link>
          </aside>
        </div>
      )}
    </main>
  );
}
