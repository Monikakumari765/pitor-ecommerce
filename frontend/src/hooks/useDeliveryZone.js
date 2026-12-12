import { useEffect, useRef, useState } from 'react';
import { fetchDeliveryZone } from '../services/api';

const storageKey = 'pitor_delivery_zone';
export const indianPincode = /^[1-9][0-9]{5}$/;

function loadPincode() {
  try {
    const pincode = JSON.parse(localStorage.getItem(storageKey) || 'null')?.pincode;
    return typeof pincode === 'string' && indianPincode.test(pincode) ? pincode : '';
  } catch {
    return '';
  }
}

export function deliveryError(error) {
  if (error.response?.status === 404 && error.response.data?.code === 'PINCODE_NOT_FOUND') {
    return 'Delivery is unavailable for this pincode.';
  }
  return 'Unable to verify pincode right now. Please try again.';
}

function rememberZone(zone) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(zone));
  } catch {
    // The selected pincode is still available for the current session.
  }
}

export function useDeliveryZone() {
  const [savedPincode] = useState(loadPincode);
  const [delivery, setDelivery] = useState(() => ({
    pincode: savedPincode,
    zone: null,
    checking: Boolean(savedPincode),
    error: '',
  }));
  const restore = useRef(null);

  useEffect(() => {
    if (!savedPincode) return undefined;
    const controller = new AbortController();
    restore.current = controller;
    fetchDeliveryZone(savedPincode, controller.signal).then((zone) => {
      if (!controller.signal.aborted) {
        setDelivery({ pincode: savedPincode, zone, checking: false, error: '' });
        rememberZone(zone);
      }
    }).catch((error) => {
      if (!controller.signal.aborted) {
        setDelivery({ pincode: savedPincode, zone: null, checking: false, error: deliveryError(error) });
      }
    });
    return () => controller.abort();
  }, [savedPincode]);

  function selectZone(zone) {
    restore.current?.abort();
    setDelivery({ pincode: zone.pincode, zone, checking: false, error: '' });
    rememberZone(zone);
  }

  return [delivery, selectZone];
}
