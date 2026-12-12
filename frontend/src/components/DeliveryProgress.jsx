import { formatRupees } from '../utils/currency';

const freeExpressMinimum = 499;

export default function DeliveryProgress({ subtotal, zone, onChooseLocation }) {
  const remaining = Math.max(0, Math.round((freeExpressMinimum - subtotal) * 100) / 100);
  const expressEligible = zone?.express_available;
  const progressText = remaining > 0
    ? `Add ${formatRupees(remaining)} more for free express delivery`
    : 'Your cart qualifies for free express delivery';

  return (
    <div className="rounded-xl border border-warm bg-cream p-4">
      {zone && !expressEligible ? (
        <p className="text-sm font-semibold text-forest">Standard delivery to {zone.city} in {zone.delivery_label}</p>
      ) : (
        <>
          <p className="text-sm font-semibold text-forest">
            {expressEligible || remaining > 0 ? progressText : 'Free express delivery minimum reached'}
          </p>
          <progress aria-label="Progress toward free express delivery" value={Math.min(subtotal, freeExpressMinimum)} max={freeExpressMinimum} className="mt-2 h-2 w-full accent-forest" />
        </>
      )}
      <button type="button" onClick={onChooseLocation} className="mt-1 block text-left text-xs font-semibold text-stone-600 underline">
        {expressEligible ? `About ${zone.eta_minutes} mins to ${zone.city} ${zone.pincode} · Change pincode`
          : zone ? 'Change pincode' : 'Check whether express delivery is available for your pincode'}
      </button>
    </div>
  );
}
