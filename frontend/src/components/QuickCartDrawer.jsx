import { useEffect, useId, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ShoppingBag, X } from 'lucide-react';
import ProductImage from './ProductImage';
import QuantityStepper from './QuantityStepper';
import { formatRupees } from '../utils/currency';

const freeExpressMinimum = 499;

export default function QuickCartDrawer({ cart, deliveryZone, products, onClose, onChooseLocation, updateQuantity }) {
  const isCheckingOut = useLocation().pathname === '/checkout';
  const dialogRef = useRef(null);
  const titleId = useId();
  const subtotal = cart.reduce((sum, item) => sum + Math.round(item.price * 100) * item.quantity, 0) / 100;
  const remaining = Math.max(0, freeExpressMinimum - subtotal);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none bg-transparent p-0 backdrop:bg-black/50"
    >
      <section className="quick-cart-panel ml-auto flex h-full w-full max-w-md flex-col bg-cream shadow-2xl">
        <header className="flex items-center justify-between border-b border-warm px-5 py-4">
          <h2 id={titleId} className="font-serif text-2xl font-bold text-ink">Your cart</h2>
          <button autoFocus type="button" onClick={onClose} aria-label="Close quick cart" className="rounded-full p-2 hover:bg-stone-100"><X className="size-5" /></button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {deliveryZone?.express_available ? (
            <div className="mb-4 rounded-xl border border-warm bg-white p-4">
              <p aria-live="polite" className="text-sm font-semibold text-forest">
                {remaining > 0 ? `Add ${formatRupees(remaining)} more for free express delivery` : 'Your cart qualifies for free express delivery'}
              </p>
              <progress aria-label="Progress toward free express delivery" value={Math.min(subtotal, freeExpressMinimum)} max={freeExpressMinimum} className="mt-2 h-2 w-full accent-forest" />
              <p className="mt-1 text-xs text-stone-600">Estimated {deliveryZone.eta_minutes} mins to {deliveryZone.city} {deliveryZone.pincode}</p>
            </div>
          ) : (
            <button type="button" onClick={onChooseLocation} className="mb-4 text-left text-sm font-semibold text-forest underline">
              {deliveryZone ? `${deliveryZone.delivery_label} · Change pincode` : 'Check your pincode for express delivery'}
            </button>
          )}
          {cart.length ? (
            <ul className="divide-y divide-warm">
              {cart.map((item) => (
                <li key={item.id} className="flex items-center gap-3 py-4">
                  <ProductImage src={item.image_url} className="size-14 shrink-0 rounded-lg" />
                  <div className="min-w-0 flex-1 break-words">
                    <p className="text-sm font-semibold">{item.name}</p>
                    <p className="text-sm text-stone-600">{formatRupees(item.price * item.quantity)}</p>
                  </div>
                  {isCheckingOut ? (
                    <span className="text-sm text-stone-600">Qty {item.quantity}</span>
                  ) : <QuantityStepper name={item.name} quantity={item.quantity} stock={products.find((product) => product.id === item.id)?.available_stock ?? 0} onChange={(quantity) => updateQuantity(item.id, quantity)} />}
                </li>
              ))}
            </ul>
          ) : (
            <div className="py-12 text-center text-stone-600">
              <ShoppingBag aria-hidden="true" className="mx-auto mb-3 size-8 text-forest" />
              <p>Your cart is empty.</p>
            </div>
          )}
        </div>
        {cart.length > 0 && (
          <footer className="border-t border-warm bg-white p-5">
            <p className="mb-3 flex justify-between font-bold"><span>Subtotal</span><span>{formatRupees(subtotal)}</span></p>
            {isCheckingOut ? (
              <button type="button" onClick={onClose} className="block w-full rounded-lg bg-forest px-4 py-3 font-semibold text-white hover:bg-forest-hover">Return to checkout</button>
            ) : (
              <Link to="/checkout" onClick={onClose} className="block rounded-lg bg-forest px-4 py-3 text-center font-semibold text-white hover:bg-forest-hover">Proceed to Checkout</Link>
            )}
            <Link to="/cart" onClick={onClose} className="mt-3 block text-center text-sm font-semibold text-forest underline">View full cart</Link>
          </footer>
        )}
      </section>
    </dialog>
  );
}
