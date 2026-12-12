import { formatCompactRupees } from '../utils/currency';
import { FREE_SHIPPING_THRESHOLD } from '../utils/deliveryService';

export default function DeliveryProgress({ subtotal, zone, onChooseLocation }) {
  const unlocked = subtotal >= FREE_SHIPPING_THRESHOLD;
  const remaining = FREE_SHIPPING_THRESHOLD - subtotal;

  return (
    <div className="rounded-xl border border-warm bg-cream p-4">
      <p aria-live="polite" className="text-sm font-semibold text-forest">
        {unlocked ? "You've unlocked FREE Delivery!" : `Add ${formatCompactRupees(remaining)} more to unlock FREE Delivery!`}
      </p>
      <progress aria-label="Progress toward free delivery" value={Math.min(subtotal, FREE_SHIPPING_THRESHOLD)} max={FREE_SHIPPING_THRESHOLD} className="mt-2 h-2 w-full accent-forest" />
      {zone?.eta && <p className="mt-2 text-sm text-forest">{zone.eta}{zone.codAvailable && ' (COD Available)'}</p>}
      <button type="button" onClick={onChooseLocation} className="mt-2 block text-left text-xs font-semibold text-stone-600 underline">
        {zone ? `${zone.district}, ${zone.state} ${zone.pincode} · Change pincode` : 'Check delivery for your pincode'}
      </button>
    </div>
  );
}
