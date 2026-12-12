import { useMemo, useState } from 'react';
import { readDeliveryStorage, writeDeliveryStorage } from '../utils/deliveryLocation';

export function useSavedDeliveryAddresses(scope) {
  const key = scope && `pitor_saved_delivery_addresses:${scope}`;
  const initial = useMemo(() => {
    const stored = readDeliveryStorage(key, []);
    return Array.isArray(stored) ? stored : [];
  }, [key]);
  const [selection, setSelection] = useState(null);
  const addresses = selection?.scope === scope ? selection.addresses : initial;

  function replaceAddresses(next) {
    setSelection({ scope, addresses: next });
    writeDeliveryStorage(key, next);
  }

  function saveAddress(address) {
    const id = address.id ?? `local-${crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-')}`;
    const updated = { ...address, id };
    replaceAddresses(address.id
      ? addresses.map((entry) => entry.id === address.id ? updated : entry)
      : [...addresses, updated]);
    return updated;
  }

  function deleteAddress(id) {
    replaceAddresses(addresses.filter((address) => address.id !== id));
  }

  return { addresses, saveAddress, deleteAddress };
}
