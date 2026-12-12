import { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { fetchDeliveryZone } from '../services/api';

export default function DeliveryLocationModal({ deliveryZone, onSelect, onClose }) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const [pincode, setPincode] = useState(deliveryZone?.pincode ?? '');
  const [result, setResult] = useState(deliveryZone ?? null);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const requestRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => {
      requestRef.current?.abort();
      dialog.close();
    };
  }, []);

  async function checkPincode(event) {
    event.preventDefault();
    if (checking) return;
    const controller = new AbortController();
    requestRef.current = controller;
    setChecking(true);
    setResult(null);
    setError('');
    try {
      const zone = await fetchDeliveryZone(pincode.trim(), controller.signal);
      if (!controller.signal.aborted) setResult(zone);
    } catch (requestError) {
      if (!controller.signal.aborted) setError(requestError.response?.data?.error || 'Could not check delivery. Try again.');
    } finally {
      if (!controller.signal.aborted) setChecking(false);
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
            <input autoFocus required type="text" inputMode="numeric" autoComplete="postal-code" pattern="[1-9][0-9]{5}" maxLength={6} value={pincode} disabled={checking} onChange={(event) => {
              setPincode(event.target.value);
              setResult(null);
              setError('');
            }} className="mt-1 w-full rounded-lg border border-warm bg-white px-3 py-2.5" />
          </label>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <button type="submit" disabled={checking} className="w-full rounded-lg bg-forest px-4 py-2.5 font-semibold text-white hover:bg-forest-hover disabled:opacity-60">{checking ? 'Checking…' : 'Check delivery'}</button>
        </form>
        {result && (
          <div className="mt-4 space-y-3 rounded-xl border border-warm bg-white p-3">
            <div role="status">
              <p className="text-sm font-semibold">{[result.city, result.pincode].filter(Boolean).join(' ')}</p>
              <p className="mt-1 text-sm text-forest">
                {result.express_available
                  ? `Express delivery estimated in ${result.eta_minutes} mins`
                  : result.delivery_label}
              </p>
            </div>
            <button type="button" onClick={() => onSelect(result)} className="w-full rounded-lg border border-forest px-3 py-2 text-sm font-semibold text-forest hover:bg-blue-50">
              Use this pincode
            </button>
          </div>
        )}
      </section>
    </dialog>
  );
}
