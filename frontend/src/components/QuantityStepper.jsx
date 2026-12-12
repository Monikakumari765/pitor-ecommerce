import { Minus, Plus } from 'lucide-react';

export default function QuantityStepper({ name, quantity, stock, onChange, className = '' }) {
  return (
    <div role="group" aria-label={`Quantity for ${name}`} className={`flex items-center justify-between rounded-lg bg-forest text-white ${className}`}>
      <button type="button" aria-label={`Remove one ${name}`} onClick={() => onChange(quantity - 1)} className="grid size-10 shrink-0 place-items-center rounded-lg hover:bg-forest-hover focus-visible:outline-white">
        <Minus className="size-4" aria-hidden="true" />
      </button>
      <output className="px-1 text-sm font-bold tabular-nums">{quantity}</output>
      <button type="button" aria-label={`Add one ${name}`} disabled={quantity >= stock} onClick={() => onChange(quantity + 1)} className="grid size-10 shrink-0 place-items-center rounded-lg hover:bg-forest-hover focus-visible:outline-white disabled:opacity-40">
        <Plus className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
