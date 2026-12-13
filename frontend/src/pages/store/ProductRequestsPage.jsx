import { useEffect, useState } from 'react';
import ProductRequestCard from '../../components/ProductRequestCard';

export default function ProductRequestsPage({ requests, canSync, refresh, onRequestProduct }) {
  const [attempt, setAttempt] = useState(0);
  const [outcome, setOutcome] = useState(null);
  const refreshing = canSync && outcome?.attempt !== attempt;
  const error = !refreshing && outcome?.error;

  useEffect(() => {
    if (!canSync) return undefined;
    let active = true;
    refresh().then(
      () => { if (active) setOutcome({ attempt, error: false }); },
      () => { if (active) setOutcome({ attempt, error: true }); },
    );
    return () => { active = false; };
  }, [attempt, canSync, refresh]);

  const unsent = requests.some((request) => request.pending);
  function refreshStatus() {
    setAttempt((current) => current + 1);
  }

  return (
    <main className="mx-auto max-w-4xl px-4 pb-16 pt-8 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-warm pb-5">
        <h1 className="store-heading font-serif">My Product Requests</h1>
        <button type="button" aria-haspopup="dialog" onClick={() => onRequestProduct()} className="rounded-store bg-forest px-4 py-2.5 text-sm font-semibold text-white hover:bg-forest-hover">Request a Product</button>
      </header>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="text-sm text-stone-700">
          {refreshing ? 'Checking for updates…' : error ? 'Could not check for updates. Requests saved on this device are still visible.' : unsent ? 'Some requests are waiting to sync.' : ''}
        </p>
        {canSync && <button type="button" disabled={refreshing} onClick={refreshStatus} className="text-sm font-semibold text-forest underline underline-offset-4 disabled:opacity-50">{error || unsent ? 'Retry sync' : 'Refresh status'}</button>}
      </div>
      {requests.length > 0 ? (
        <ul className="mt-4 space-y-3">
          {requests.map((request) => <li key={request.id}><ProductRequestCard request={request} /></li>)}
        </ul>
      ) : !refreshing && (
        <p className="mt-4 rounded-store border border-warm bg-paper p-6 text-sm text-stone-700">Your product requests will appear here.</p>
      )}
    </main>
  );
}
