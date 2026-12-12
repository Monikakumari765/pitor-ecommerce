import { useState } from 'react';
import { indianPincode } from '../../utils/deliveryLocation';

const fieldClass = 'mt-1 block w-full rounded-lg border border-warm bg-white px-3 py-2.5 text-ink';

export default function DeliveryAddressForm({ address, pending, onSave, onCancel }) {
  const [draft, setDraft] = useState({
    id: address?.id,
    label: address?.label ?? 'Home',
    street: address?.street ?? '',
    area: address?.area ?? '',
    city: address?.city ?? '',
    state: address?.state ?? '',
    pincode: address?.pincode ?? '',
  });
  const [error, setError] = useState('');

  function submit(event) {
    event.preventDefault();
    const { street, area, city, pincode } = draft;
    if (!street.trim() || !area.trim() || !city.trim() || !indianPincode.test(pincode.trim())) {
      setError('Enter a street, area, city, and a valid six-digit Indian pincode.');
      return;
    }
    setError('');
    onSave({ ...draft, street: street.trim(), area: area.trim(), city: city.trim(), pincode: pincode.trim() });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <fieldset disabled={pending} className="grid min-w-0 gap-3 sm:grid-cols-2">
        <label className="block text-sm font-semibold">Label
          <select value={draft.label} onChange={(event) => setDraft({ ...draft, label: event.target.value })} className={fieldClass}>
            <option>Home</option><option>Work</option><option>Other</option>
          </select>
        </label>
        <label className="block text-sm font-semibold">Flat, house or street
          <input required type="text" autoComplete="street-address" maxLength={200} value={draft.street} onChange={(event) => setDraft({ ...draft, street: event.target.value })} className={fieldClass} />
        </label>
        <label className="block text-sm font-semibold">Area
          <input required type="text" autoComplete="address-level3" maxLength={100} value={draft.area} onChange={(event) => setDraft({ ...draft, area: event.target.value })} className={fieldClass} />
        </label>
        <label className="block text-sm font-semibold">City
          <input required type="text" autoComplete="address-level2" maxLength={100} value={draft.city} onChange={(event) => setDraft({ ...draft, city: event.target.value })} className={fieldClass} />
        </label>
        <label className="block text-sm font-semibold">Pincode
          <input required type="text" autoComplete="postal-code" inputMode="numeric" maxLength={6} value={draft.pincode} onChange={(event) => setDraft({ ...draft, pincode: event.target.value })} className={fieldClass} />
        </label>
      </fieldset>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={pending} className="rounded-lg bg-forest px-4 py-2.5 text-sm font-semibold text-white hover:bg-forest-hover disabled:opacity-60">{pending ? 'Checking delivery…' : 'Save and use address'}</button>
        <button type="button" onClick={onCancel} disabled={pending} className="rounded-lg border border-warm bg-white px-4 py-2.5 text-sm font-semibold text-forest hover:bg-cream disabled:opacity-60">Cancel</button>
      </div>
    </form>
  );
}
