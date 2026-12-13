import { formatRupees } from '../utils/currency';

export default function OrderActionBar({ total, error, children }) {
  return (
    <div className="order-action">
      {error && (
        <p role="alert" className="col-span-full rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 xl:mb-2">
          {error}
        </p>
      )}
      <div className="order-action-total min-w-0">
        <span className="block text-xs text-stone-600">Total payable</span>
        <span className="block [overflow-wrap:anywhere] font-semibold text-ink tabular-nums">{formatRupees(total)}</span>
      </div>
      {children}
    </div>
  );
}
