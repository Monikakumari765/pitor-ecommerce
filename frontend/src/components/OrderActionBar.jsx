import { formatRupees } from '../utils/currency';

export default function OrderActionBar({ total, children }) {
  return (
    <div className="order-action">
      <div className="order-action-total min-w-0">
        <span className="block text-xs text-stone-600">Total payable</span>
        <span className="block [overflow-wrap:anywhere] font-semibold text-ink tabular-nums">{formatRupees(total)}</span>
      </div>
      {children}
    </div>
  );
}
