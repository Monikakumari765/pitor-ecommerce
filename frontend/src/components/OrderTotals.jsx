import { formatCompactRupees, formatRupees } from '../utils/currency';

export default function OrderTotals({ subtotal, bundleSavings, coupon, shippingFee, total }) {
  return (
    <dl className="space-y-3 text-sm">
      <div className="flex justify-between gap-3 text-stone-600">
        <dt>Subtotal</dt><dd>{formatRupees(subtotal)}</dd>
      </div>
      {bundleSavings > 0 && (
        <div className="flex justify-between gap-3 font-semibold text-forest">
          <dt>Bundle savings</dt><dd>−{formatRupees(bundleSavings)}</dd>
        </div>
      )}
      {coupon && (
        <div className="flex justify-between gap-3 font-medium text-forest">
          <dt className="min-w-0 [overflow-wrap:anywhere]">Discount <span className="rounded-full border border-gold bg-cream px-2 py-0.5 text-xs font-semibold text-gold">{coupon.code}</span></dt>
          <dd className="shrink-0">−{formatRupees(coupon.discount_amount)}</dd>
        </div>
      )}
      <div className="flex justify-between gap-3 text-stone-600">
        <dt>Delivery Fee</dt>
        <dd className={shippingFee === 0 ? 'font-semibold text-forest' : ''}>
          {shippingFee === 0 ? 'FREE' : formatCompactRupees(shippingFee)}
        </dd>
      </div>
      <div className="flex justify-between gap-3 border-t border-warm pt-3 text-base font-bold text-ink">
        <dt>Total Payable</dt><dd>{formatRupees(total)}</dd>
      </div>
    </dl>
  );
}
