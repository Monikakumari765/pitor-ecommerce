export const indianPincode = /^[1-9][0-9]{5}$/;

export function deliveryStorageScope(user, ready) {
  if (!ready) return null;
  if (user?.uid) return `firebase:${user.uid}`;
  if (user?.id) return `pitor:${user.id}`;
  return 'guest';
}

export function readDeliveryStorage(key, fallback) {
  if (!key) return fallback;
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

export function writeDeliveryStorage(key, value) {
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // The current session can still use the selection.
  }
}

export function addressLine(address) {
  return [address?.street, address?.area].filter(Boolean).join(', ');
}
