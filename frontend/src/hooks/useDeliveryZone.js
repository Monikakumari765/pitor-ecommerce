import { useEffect, useMemo, useRef, useState } from 'react';
import { readDeliveryStorage, writeDeliveryStorage } from '../utils/deliveryLocation';
import { checkDelivery, getDeliveryEstimate, indianPincode } from '../utils/deliveryService';

const legacyKey = 'pitor_delivery_zone';
const emptyDelivery = { pincode: '', zone: null, checking: false, error: '' };

function restoreLocation(key, scope) {
  if (!scope) return null;
  const legacy = readDeliveryStorage(legacyKey, null);
  const guest = readDeliveryStorage(`${legacyKey}:guest`, legacy);
  const saved = readDeliveryStorage(key, scope === 'guest' ? legacy : { pincode: guest?.pincode });
  return typeof saved?.pincode === 'string' && indianPincode.test(saved.pincode) ? saved : null;
}

export function useDeliveryZone(scope) {
  const key = scope && `${legacyKey}:${scope}`;
  const saved = useMemo(() => restoreLocation(key, scope), [key, scope]);
  const cached = useMemo(() => {
    if (saved?.available !== true || !saved.eta || !saved.headerLabel || !saved.badge ||
        typeof saved.district !== 'string' || !saved.district.trim() ||
        typeof saved.state !== 'string' || !saved.state.trim()) return null;
    return { ...saved, ...getDeliveryEstimate(saved.district) };
  }, [saved]);
  const initial = saved
    ? { pincode: saved.pincode, zone: cached, checking: !cached, error: '' }
    : emptyDelivery;
  const [selection, setSelection] = useState(null);
  const delivery = selection?.scope === scope ? selection.delivery : initial;
  const restore = useRef(null);

  useEffect(() => {
    if (!saved || cached) return undefined;
    const controller = new AbortController();
    restore.current = controller;
    checkDelivery(saved.pincode, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (!result.available) {
        setSelection({ scope, delivery: { pincode: saved.pincode, zone: null, checking: false, error: result.message } });
        return;
      }
      const verified = { ...saved, ...result, city: saved.city || result.city };
      setSelection({ scope, delivery: { pincode: result.pincode, zone: verified, checking: false, error: '' } });
      writeDeliveryStorage(key, verified);
    });
    return () => controller.abort();
  }, [cached, key, saved, scope]);

  function selectZone(zone) {
    restore.current?.abort();
    const details = zone.addressId === undefined && zone.pincode === delivery.zone?.pincode ? delivery.zone : null;
    const selected = { ...details, ...zone, city: details?.city || zone.city };
    setSelection({ scope, delivery: { pincode: zone.pincode, zone: selected, checking: false, error: '' } });
    writeDeliveryStorage(key, selected);
  }

  return [delivery, selectZone];
}
