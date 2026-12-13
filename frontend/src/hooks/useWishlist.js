import { useEffect, useState } from 'react';
import { fetchWishlist, toggleWishlist } from '../services/api';

function loadWishlist(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '[]');
    return new Set(Array.isArray(saved) ? saved.filter(Number.isInteger) : []);
  } catch {
    return new Set();
  }
}

export function useWishlist(user, notify) {
  const key = `pitor_wishlist_${user?.provider === 'google' ? `firebase:${user.uid}` : user?.id ?? 'guest'}`;
  const [ids, setIds] = useState(() => loadWishlist(key));
  const [synced, setSynced] = useState(!user);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(null);
  const [attempt, retry] = useState(0);

  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify([...ids])); } catch { /* Keep the session wishlist. */ }
  }, [ids, key]);

  useEffect(() => {
    if (!user) return undefined;
    const controller = new AbortController();
    fetchWishlist(controller.signal).then((products) => {
      if (controller.signal.aborted) return;
      setIds(new Set(products.map(({ id }) => id)));
      setSynced(true);
      setError('');
    }).catch((requestError) => {
      if (controller.signal.aborted) return;
      const data = requestError.response?.data;
      setError(data?.code === 'GOOGLE_LINK_REQUIRED' ? '' : data?.error || 'Could not sync your wishlist.');
    });
    return () => controller.abort();
  }, [user, attempt]);

  async function toggle(productId) {
    if (!synced || pending !== null) return;
    setPending(productId);
    setError('');
    try {
      const wishlisted = user ? (await toggleWishlist(productId)).wishlisted : !ids.has(productId);
      setIds((current) => {
        const next = new Set(current);
        if (wishlisted) next.add(productId);
        else next.delete(productId);
        return next;
      });
      notify(wishlisted ? 'Saved to your wishlist.' : 'Removed from your wishlist.');
    } catch (requestError) {
      setSynced(false);
      setError(requestError.response?.data?.error || 'Could not update your wishlist.');
      notify('Could not update your wishlist.');
      retry((count) => count + 1);
    } finally {
      setPending(null);
    }
  }

  return { ids, synced, error, pending, toggle, reload: () => retry((count) => count + 1) };
}
