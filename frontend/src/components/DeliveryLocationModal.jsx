import { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { fetchDeliveryZone } from '../services/api';

export default function DeliveryLocationModal({ deliveryZone, onSelect, onClose }) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const [pincode, setPincode] = useState(deliveryZone?.pincode ?? '');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const active = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    active.current = true;
    return () => {
      active.current = false;
      dialog.close();
    };
  }, []);

  async function checkPincode(event) {
    event.preventDefault();
    if (checking) return;
    setChecking(true);
    setError('');
    try {
      const zone = await fetchDeliveryZone(pincode.trim());
      if (active.current) onSelect(zone);
    } catch (requestError) {
      if (active.current) setError(requestError.response?.data?.error || 'Could not check delivery. Try again.');
    } finally {
      if (active.current) setChecking(false);
    }
  }

  return (
    <dialog ref={dialogRef} aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }} className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-warm bg-cream p-0 shadow-xl backdrop:bg-black/55">
      <section className="p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 id={titleId} className="font-serif text-2xl font-bold">Delivery location</h2>
          <button type="button" onClick={onClose} aria-label="Close delivery location" className="rounded-full p-2 hover:bg-stone-100"><X className="size-5" /></button>
        </div>
        <form onSubmit={checkPincode} className="mt-4 space-y-3">
          <label className="block text-sm font-semibold">Indian pincode
            <input autoFocus required type="text" inputMode="numeric" autoComplete="postal-code" pattern="[1-9][0-9]{5}" maxLength={6} value={pincode} onChange={(event) => setPincode(event.target.value)} className="mt-1 w-full rounded-lg border border-warm bg-white px-3 py-2.5" />
          </label>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <button type="submit" disabled={checking} className="w-full rounded-lg bg-forest px-4 py-2.5 font-semibold text-white hover:bg-forest-hover disabled:opacity-60">{checking ? 'Checking…' : 'Check delivery'}</button>
        </form>
      </section>
    </dialog>
  );
}
