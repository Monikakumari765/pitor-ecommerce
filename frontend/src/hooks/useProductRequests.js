import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createProductRequest, fetchProductRequests } from '../services/api';
import { deliveryStorageScope, readDeliveryStorage, writeDeliveryStorage } from '../utils/deliveryLocation';

const browserKeyStorage = 'pitor_product_requests_browser_key';

function readRequests(key) {
  const requests = readDeliveryStorage(key, []);
  return Array.isArray(requests)
    ? requests.filter((request) => typeof request?.id === 'string' && typeof request.product_name === 'string')
    : [];
}

export function useProductRequests(scope, accountReady) {
  const storageKey = scope ? `pitor_product_requests:${scope}` : null;
  const canSync = Boolean(scope && (scope === 'guest' || accountReady));
  const initial = useMemo(() => readRequests(storageKey), [storageKey]);
  const cache = useRef(new Map());
  const inFlight = useRef(new Map());
  const browserKey = useRef(null);
  const [snapshots, setSnapshots] = useState({});
  const requests = snapshots[storageKey] ?? initial;

  const getIdentity = useCallback(() => {
    if (scope !== 'guest') {
      const user = readDeliveryStorage('pitor_user', null);
      const token = localStorage.getItem('pitor_token');
      if (!token || deliveryStorageScope(user, true) !== scope) throw new Error('Your account is no longer connected.');
      return { token };
    }
    if (!browserKey.current) {
      const savedKey = readDeliveryStorage(browserKeyStorage, '');
      browserKey.current = typeof savedKey === 'string' && /^[a-f0-9]{64}$/.test(savedKey)
        ? savedKey
        : Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, '0')).join('');
      writeDeliveryStorage(browserKeyStorage, browserKey.current);
    }
    return { browserKey: browserKey.current };
  }, [scope]);

  const remember = useCallback((updates, requireStorage = false) => {
    const records = new Map([
      ...(cache.current.get(storageKey) ?? []),
      ...readRequests(storageKey),
      ...updates,
    ].map((record) => [record.id, record]));
    const next = [...records.values()].sort((left, right) => Date.parse(right.created_at) - Date.parse(left.created_at));

    let stored = false;
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      stored = true;
    } catch {
      if (requireStorage) return false;
    }
    cache.current.set(storageKey, next);
    setSnapshots((previous) => ({ ...previous, [storageKey]: next }));
    return stored;
  }, [storageKey]);

  const send = useCallback(async (request) => {
    const active = inFlight.current.get(request.id);
    if (active) return active;
    const submission = createProductRequest(request, getIdentity()).then((saved) => {
      const confirmed = { ...saved, pending: false };
      remember([confirmed]);
      return confirmed;
    }).finally(() => inFlight.current.delete(request.id));
    inFlight.current.set(request.id, submission);
    return submission;
  }, [getIdentity, remember]);

  const flush = useCallback(async () => {
    const current = cache.current.get(storageKey) ?? readRequests(storageKey);
    for (const request of current) {
      if (!request.pending) continue;
      try {
        await send(request);
      } catch (error) {
        const status = error.response?.status;
        if (!status || [401, 403, 404, 429].includes(status) || status >= 500) break;
      }
    }
  }, [send, storageKey]);

  useEffect(() => {
    if (!canSync) return undefined;
    const sync = () => void flush();
    const timer = window.setTimeout(sync, 0);
    window.addEventListener('online', sync);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('online', sync);
    };
  }, [canSync, flush]);

  const refresh = useCallback(async () => {
    if (!canSync) return;
    const identity = getIdentity();
    await flush();
    const remote = await fetchProductRequests(identity);
    remember(remote.map((request) => ({ ...request, pending: false })));
  }, [canSync, flush, getIdentity, remember]);

  async function submit(details) {
    if (!storageKey) throw new Error('Your account is still loading. Please try again.');
    const request = { ...details, id: crypto.randomUUID(), status: 'Received', created_at: new Date().toISOString(), pending: true };
    if (remember([request], true)) {
      if (canSync) void send(request).catch(() => {});
      return request;
    }
    if (!canSync) throw new Error('Could not save on this device. Try again when your account connects.');
    try {
      return await send(request);
    } catch {
      throw new Error('Could not send your request or save it on this device. Please try again.');
    }
  }

  return { requests, canSync, refresh, submit };
}
