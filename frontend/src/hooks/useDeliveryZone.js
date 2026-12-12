import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchDeliveryZone } from '../services/api';
import { indianPincode, readDeliveryStorage, writeDeliveryStorage } from '../utils/deliveryLocation';

export { indianPincode };

const legacyKey = 'pitor_delivery_zone';
const emptyDelivery = { pincode: '', zone: null, checking: false, error: '' };

function restoreDelivery(key, scope) {
  if (!scope) return emptyDelivery;
  const legacy = readDeliveryStorage(legacyKey, null);
  const guest = readDeliveryStorage(`${legacyKey}:guest`, legacy);
  const saved = readDeliveryStorage(key, scope === 'guest' ? legacy : { pincode: guest?.pincode });
  if (typeof saved?.pincode !== 'string' || !indianPincode.test(saved.pincode)) return emptyDelivery;
  const zone = saved.district && saved.state && typeof saved.express_available === 'boolean' ? saved : null;
  return { pincode: saved.pincode, zone, checking: true, error: '' };
}

export function deliveryError(error) {
  if (error.response?.status === 404 && error.response.data?.code === 'PINCODE_NOT_FOUND') {
    return 'Delivery is unavailable for this pincode.';
  }
  return 'Unable to verify pincode right now. Please try again.';
}

export function useDeliveryZone(scope) {
  const key = scope && `${legacyKey}:${scope}`;
  const initial = useMemo(() => restoreDelivery(key, scope), [key, scope]);
  const [selection, setSelection] = useState(null);
  const delivery = selection?.scope === scope ? selection.delivery : initial;
  const restore = useRef(null);

  useEffect(() => {
    if (!initial.pincode) return undefined;
    const controller = new AbortController();
    restore.current = controller;
    fetchDeliveryZone(initial.pincode, controller.signal).then((zone) => {
      if (controller.signal.aborted) return;
      const verified = { ...initial.zone, ...zone, city: initial.zone?.city || zone.city, state: initial.zone?.state || zone.state };
      setSelection({ scope, delivery: { pincode: zone.pincode, zone: verified, checking: false, error: '' } });
      writeDeliveryStorage(key, verified);
    }).catch((error) => {
      if (controller.signal.aborted) return;
      const zone = error.response?.data?.code === 'PINCODE_NOT_FOUND' ? null : initial.zone;
      setSelection({ scope, delivery: { ...initial, zone, checking: false, error: deliveryError(error) } });
    });
    return () => controller.abort();
  }, [initial, key, scope]);

  function selectZone(zone) {
    restore.current?.abort();
    const details = zone.addressId === undefined && zone.pincode === delivery.zone?.pincode ? delivery.zone : null;
    const selected = { ...details, ...zone, city: details?.city || zone.city, state: details?.state || zone.state };
    setSelection({ scope, delivery: { pincode: zone.pincode, zone: selected, checking: false, error: '' } });
    writeDeliveryStorage(key, selected);
  }

  return [delivery, selectZone];
}
