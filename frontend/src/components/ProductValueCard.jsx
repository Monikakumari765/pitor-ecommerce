import { ChevronDown } from 'lucide-react';
import { productEditorial } from '../data/productEditorial';
import { formatRupees } from '../utils/currency';

export default function ProductValueCard({ product }) {
  const { highlights, care } = productEditorial(product);
  const direct = Math.round(product.price * 100);
  const reference = product.original_price > product.price ? Math.round(product.original_price * 100) : null;
  const comparison = reference ?? Math.round(direct * 1.25);

  return (
    <details className="group rounded-xl border border-warm bg-cream">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-forest [&::-webkit-details-marker]:hidden">
        <span className="font-serif text-xl font-bold">Why We Made This</span>
        <ChevronDown aria-hidden="true" className="size-5 shrink-0 group-open:rotate-180" />
      </summary>
      <div className="grid gap-5 border-t border-warm p-4 text-sm sm:grid-cols-2">
        <div>
          <h3 className="font-semibold text-ink">Craft &amp; Material Highlights</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-stone-700">
            {highlights.map((highlight) => <li key={highlight}>{highlight}</li>)}
          </ul>
          <h3 className="mt-4 font-semibold text-ink">Care &amp; Longevity Tips</h3>
          <p className="mt-1 text-stone-700">{care}</p>
        </div>
        <div className="rounded-xl border border-warm bg-white p-3 sm:p-4">
          <h3 className="font-semibold text-ink">Fair Price Comparison</h3>
          <dl className="mt-2 space-y-2 text-stone-700">
            <div className="flex flex-wrap justify-between gap-x-2"><dt>{reference ? 'Reference price' : 'Illustrative retail price'}</dt><dd>{formatRupees(comparison / 100)}</dd></div>
            <div className="flex flex-wrap justify-between gap-x-2 font-semibold text-ink"><dt>Pitor Direct Price</dt><dd>{formatRupees(direct / 100)}</dd></div>
            <div className="flex flex-wrap justify-between gap-x-2 border-t border-warm pt-2 font-semibold text-forest"><dt>Price difference</dt><dd>{formatRupees((comparison - direct) / 100)}</dd></div>
          </dl>
          {!reference && <p className="mt-2 text-xs text-stone-600">The illustration adds a hypothetical 25% retail markup to Pitor’s price.</p>}
        </div>
      </div>
    </details>
  );
}
