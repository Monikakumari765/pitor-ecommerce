import { useEffect, useId, useRef, useState } from 'react';
import { deliveryError, indianPincode } from '../hooks/useDeliveryZone';
import { fetchDeliveryZone } from '../services/api';

export default function PincodeCheck({ delivery, onSelect, onDone }) {
  const feedbackId = useId();
  const [draft, setDraft] = useState(null);
  const [problem, setProblem] = useState(null);
  const [pendingPincode, setPendingPincode] = useState(null);
  const requestRef = useRef(null);

  useEffect(() => () => requestRef.current?.abort(), []);

  const pincode = draft ?? delivery.pincode;
  const checking = pendingPincode !== null || (delivery.checking && delivery.pincode === pincode);
  const result = !checking && !problem && delivery.zone?.pincode === pincode ? delivery.zone : null;
  const error = checking ? '' : problem ?? (draft === null ? delivery.error : '');

  async function checkPincode(event) {
    event.preventDefault();
    const normalized = pincode.trim();
    requestRef.current?.abort();
    setProblem(null);
    setDraft(normalized);
    if (!indianPincode.test(normalized)) {
      setPendingPincode(null);
      setProblem('Enter a six-digit Indian pincode that starts with 1–9.');
      return;
    }

    const controller = new AbortController();
    requestRef.current = controller;
    setPendingPincode(normalized);
    try {
      const zone = await fetchDeliveryZone(normalized, controller.signal);
      if (!controller.signal.aborted) {
        onSelect(zone);
        setDraft(null);
      }
    } catch (requestError) {
      if (!controller.signal.aborted) setProblem(deliveryError(requestError));
    } finally {
      if (!controller.signal.aborted) setPendingPincode(null);
    }
  }

  return (
    <form noValidate onSubmit={checkPincode} className="space-y-3">
      <label className="block text-sm font-semibold">
        Indian pincode
        <input
          required
          type="text"
          inputMode="numeric"
          autoComplete="postal-code"
          aria-describedby={feedbackId}
          aria-invalid={Boolean(error)}
          value={pincode}
          onChange={(event) => {
            requestRef.current?.abort();
            setPendingPincode(null);
            setDraft(event.target.value);
            setProblem(null);
          }}
          className="mt-1 w-full rounded-lg border border-warm bg-white px-3 py-2.5"
        />
      </label>
      <div id={feedbackId}>
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {checking && (
          <div role="status" className="space-y-2 rounded-xl border border-warm bg-white p-3">
            <span className="sr-only">Checking delivery availability…</span>
            <div aria-hidden="true" className="h-3 w-3/5 rounded bg-stone-100 motion-safe:animate-pulse" />
            <div aria-hidden="true" className="h-3 w-4/5 rounded bg-blue-50 motion-safe:animate-pulse" />
          </div>
        )}
        {result && (
          <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950">
            <p className="font-semibold">Delivery available to {result.city} {result.pincode}</p>
            <p className="mt-1">
              {result.express_available
                ? `Same-day express delivery · about ${result.eta_minutes} minutes`
                : `Estimated delivery in ${result.delivery_label}`}
            </p>
            <p className="mt-1">{result.cod_available ? 'Cash on delivery available.' : 'Cash on delivery unavailable. Pay online at checkout.'}</p>
          </div>
        )}
      </div>
      <button type="submit" disabled={checking} className="w-full rounded-lg bg-forest px-4 py-2.5 font-semibold text-white hover:bg-forest-hover disabled:opacity-60">
        {checking ? 'Checking…' : 'Check delivery'}
      </button>
      {onDone && result && (
        <button type="button" onClick={onDone} className="w-full rounded-lg border border-forest px-3 py-2 text-sm font-semibold text-forest hover:bg-blue-50">Done</button>
      )}
    </form>
  );
}
