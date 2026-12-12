import { BriefcaseBusiness, House, MapPin, Pencil, Plus, Trash2 } from 'lucide-react';

export default function SavedDeliveryAddresses({ addresses, activeId, pending, onSelect, onAdd, onEdit, onDelete }) {
  return (
    <section aria-label="Your saved addresses" className="space-y-3 border-t border-warm pt-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-serif text-xl font-bold">Your saved addresses</h3>
        <button type="button" onClick={onAdd} disabled={pending} className="inline-flex items-center gap-1 rounded-lg px-2 py-2 text-sm font-semibold text-forest hover:bg-white disabled:opacity-60"><Plus className="size-4" aria-hidden="true" /> Add New Address</button>
      </div>
      {addresses.length === 0 ? <p className="text-sm text-stone-600">Save an address to select it next time.</p> : (
        <ul className="space-y-2">
          {addresses.map((address) => {
            const Icon = address.label === 'Home' ? House : address.label === 'Work' ? BriefcaseBusiness : MapPin;
            const fullAddress = [address.street, address.area, address.city, address.state, address.pincode].filter(Boolean).join(', ');
            const active = activeId === address.id;
            return (
              <li key={address.id} className={`flex items-start rounded-xl border bg-white ${active ? 'border-forest' : 'border-warm'}`}>
                <button type="button" aria-pressed={active} onClick={() => onSelect(address)} disabled={pending} className="flex min-w-0 flex-1 items-start gap-3 rounded-l-xl p-3 text-left hover:bg-cream disabled:opacity-60">
                  <Icon className="mt-0.5 size-5 shrink-0 text-forest" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block text-sm font-bold">{address.label}{active && <span className="ml-2 text-xs font-medium text-forest">Selected</span>}</span>
                    <span className="mt-0.5 block break-words text-sm text-stone-600">{fullAddress}</span>
                  </span>
                </button>
                <div className="flex shrink-0 items-center gap-0.5 p-1 sm:p-2">
                  <button type="button" onClick={() => onEdit(address)} disabled={pending} aria-label={`Edit ${address.label} address at ${address.street}`} className="grid size-8 place-items-center rounded-full text-forest hover:bg-cream disabled:opacity-60"><Pencil className="size-4" aria-hidden="true" /></button>
                  <button type="button" onClick={() => onDelete(address)} disabled={pending} aria-label={`Delete ${address.label} address at ${address.street}`} className="grid size-8 place-items-center rounded-full text-red-700 hover:bg-red-50 disabled:opacity-60"><Trash2 className="size-4" aria-hidden="true" /></button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
