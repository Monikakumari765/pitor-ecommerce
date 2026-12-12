import { useEffect, useId, useRef, useState } from 'react';
import { LocateFixed, MapPin, Search } from 'lucide-react';
import { reverseDeliveryLocation, searchDeliveryLocations } from '../../services/api';
import { checkDelivery, indianPincode, invalidPincodeMessage } from '../../utils/deliveryService';
import DeliveryDetails from './DeliveryDetails';

export default function DeliveryLocationSearch({ busy, onSelect }) {
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState(null);
  const [detection, setDetection] = useState({ loading: false, error: '' });
  const locationRequest = useRef(null);
  const inputRef = useRef(null);
  const resultsId = useId();
  const normalized = query.trim().replace(/\s+/g, ' ');
  const numeric = /^[0-9]+$/.test(normalized);
  const searchable = numeric ? indianPincode.test(normalized) : normalized.length >= 3;
  const matchingSearch = search?.query === normalized ? search : null;
  const matches = matchingSearch?.matches ?? [];

  useEffect(() => {
    if (!searchable) return undefined;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        if (numeric) {
          const result = await checkDelivery(normalized, controller.signal);
          if (!controller.signal.aborted) {
            setSearch({ query: normalized, matches: result.available ? [result] : [], error: result.message });
          }
          return;
        }
        const results = await searchDeliveryLocations(normalized, controller.signal);
        if (!controller.signal.aborted) setSearch({ query: normalized, matches: results, error: '' });
      } catch (error) {
        if (!controller.signal.aborted) {
          setSearch({ query: normalized, matches: [], error: error.response?.data?.error || 'Could not search delivery locations. Try again.' });
        }
      }
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [normalized, numeric, searchable]);

  useEffect(() => () => locationRequest.current?.abort(), []);

  async function chooseLocation(location) {
    if (await onSelect(location)) setQuery('');
  }

  function detectLocation() {
    if (!navigator.geolocation) {
      setDetection({ loading: false, error: 'Location detection is unavailable in this browser. Search by area or pincode.' });
      return;
    }
    const controller = new AbortController();
    locationRequest.current?.abort();
    locationRequest.current = controller;
    setDetection({ loading: true, error: '' });
    setQuery('');
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      if (controller.signal.aborted) return;
      try {
        const location = await reverseDeliveryLocation(coords.latitude, coords.longitude, controller.signal);
        if (controller.signal.aborted) return;
        if (!indianPincode.test(location?.pincode)) throw new Error('Missing pincode');
        await onSelect(location);
      } catch (error) {
        if (!controller.signal.aborted) {
          setDetection({ loading: true, error: error.response?.data?.error || 'Could not find your address. Search by area or pincode.' });
          const city = error.response?.data?.city;
          if (city) setQuery(city);
          inputRef.current?.focus();
        }
      } finally {
        if (!controller.signal.aborted) setDetection((current) => ({ ...current, loading: false }));
      }
    }, (error) => {
      if (controller.signal.aborted) return;
      setDetection({
        loading: false,
        error: error.code === 1
          ? 'Location permission was denied. Search by area or pincode instead.'
          : 'Could not get your location. Try again or search by area or pincode.',
      });
    }, { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 });
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[auto_auto_minmax(0,1fr)] sm:items-start">
        <div>
          <button type="button" onClick={detectLocation} disabled={busy || detection.loading} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-forest px-4 py-3 text-sm font-semibold text-white hover:bg-forest-hover disabled:opacity-60">
            <LocateFixed aria-hidden="true" className="size-4 shrink-0" />
            {detection.loading ? 'Detecting location…' : 'Detect my location'}
          </button>
        </div>
        <span className="mx-auto grid size-8 place-items-center rounded-full border border-warm bg-white text-[10px] font-bold text-stone-600 sm:mt-1.5">OR</span>
        <div className="min-w-0">
          <label className="flex items-center gap-2 rounded-lg border border-warm bg-white px-3 py-2.5 focus-within:ring-2 focus-within:ring-forest">
            <Search className="size-4 shrink-0 text-forest" aria-hidden="true" />
            <span className="sr-only">Search delivery location</span>
            <input ref={inputRef} type="search" value={query} role="searchbox" aria-controls={resultsId} placeholder="Search area, city or pincode" maxLength={80} disabled={busy} onChange={(event) => {
              locationRequest.current?.abort();
              setQuery(event.target.value);
              setDetection({ loading: false, error: '' });
            }} onKeyDown={(event) => {
              if (event.key === 'Enter' && !busy && matches.length) {
                event.preventDefault();
                void chooseLocation(matches[0]);
              }
            }} className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
          </label>
        </div>
      </div>
      <div id={resultsId}>
        {detection.error && <p role="alert" className="mb-2 rounded-lg bg-red-50 p-3 text-sm text-red-800">{detection.error}</p>}
        {matchingSearch?.error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{matchingSearch.error}</p>
          : searchable && !matchingSearch ? <p role="status" className="text-sm text-stone-600">Searching locations…</p>
          : searchable && matches.length === 0 ? <p role="status" className="text-sm text-stone-600">No matching locations. Try another area or pincode.</p>
          : numeric && !searchable ? <p className="text-sm text-stone-600">{invalidPincodeMessage}</p> : null}
        {searchable && matches.length > 0 && (
          <ul aria-label="Location suggestions" className="max-h-56 divide-y divide-warm overflow-y-auto rounded-xl border border-warm bg-white">
            {matches.map((location) => (
              <li key={JSON.stringify(location)}>
                <button type="button" disabled={busy} onClick={() => void chooseLocation(location)} className="flex w-full items-start gap-2 px-3 py-2.5 text-left text-sm hover:bg-cream disabled:opacity-60">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-forest" aria-hidden="true" />
                  {location.available ? (
                    <span className="min-w-0 flex-1 space-y-1">
                      <span className="block font-semibold text-forest">Use pincode {location.pincode}</span>
                      <DeliveryDetails location={location} />
                    </span>
                  ) : (
                    <span className="min-w-0 break-words">
                      <span className="block font-semibold">{location.area || location.city}</span>
                      <span className="block text-stone-600">{[location.city, location.state, location.pincode].filter(Boolean).join(', ')}</span>
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="text-xs text-stone-600">Location detection uses <a className="underline underline-offset-2" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>.</p>
    </div>
  );
}
