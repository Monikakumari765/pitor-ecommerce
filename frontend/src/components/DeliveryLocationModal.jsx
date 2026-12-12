import { useEffect, useId, useRef, useState } from 'react';
import { MapPin, X } from 'lucide-react';
import { fetchDeliveryZone } from '../services/api';
import { deliveryError } from '../hooks/useDeliveryZone';
import { indianPincode } from '../utils/deliveryLocation';
import DeliveryAddressForm from './location/DeliveryAddressForm';
import DeliveryLocationSearch from './location/DeliveryLocationSearch';
import SavedDeliveryAddresses from './location/SavedDeliveryAddresses';

export default function DeliveryLocationModal({ delivery, addressBook, onSelect, onClose }) {
  const dialogRef = useRef(null);
  const requestRef = useRef(null);
  const titleId = useId();
  const [form, setForm] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => {
      requestRef.current?.abort();
      requestRef.current = null;
      dialog.close();
    };
  }, []);

  async function selectLocation(location, save = false) {
    if (requestRef.current) return;
    setError('');
    if (!indianPincode.test(location.pincode)) {
      setError('Please enter a valid 6-digit Indian pincode.');
      return;
    }

    const controller = new AbortController();
    requestRef.current = controller;
    setChecking(true);
    try {
      const verified = await fetchDeliveryZone(location.pincode, controller.signal);
      if (controller.signal.aborted) return;
      const selected = {
        label: location.label || '',
        street: location.street || '',
        area: location.area || '',
        city: location.city || verified.city,
        state: location.state || verified.state,
        pincode: verified.pincode,
      };
      const address = save ? addressBook.saveAddress({ ...selected, id: location.id }) : location;
      onSelect({ ...verified, ...selected, addressId: address.id || null });
      onClose();
    } catch (requestError) {
      if (!controller.signal.aborted) setError(deliveryError(requestError));
    } finally {
      if (!controller.signal.aborted) {
        requestRef.current = null;
        setChecking(false);
      }
    }
  }

  function showForm(address) {
    setError('');
    setDeleting(null);
    setForm(address);
  }

  function removeAddress() {
    addressBook.deleteAddress(deleting.id);
    if (delivery.zone?.addressId === deleting.id) {
      onSelect({ ...delivery.zone, label: '', street: '', area: '', addressId: null });
    }
    setDeleting(null);
  }

  return (
    <dialog ref={dialogRef} aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }} className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-2xl border border-warm bg-cream p-0 text-ink shadow-xl backdrop:bg-black/55">
      <section className="space-y-5 p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 id={titleId} className="font-serif text-2xl font-bold sm:text-3xl">Change Location</h2>
          <button type="button" onClick={onClose} aria-label="Close Change Location" className="rounded-full p-2 hover:bg-white"><X className="size-5" aria-hidden="true" /></button>
        </div>

        {checking && !form && <p role="status" className="rounded-lg border border-warm bg-white p-3 text-sm font-medium text-forest">Checking delivery availability…</p>}
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}

        {form ? (
          <section aria-label={form.id ? 'Edit address' : 'Add new address'} className="space-y-3 border-t border-warm pt-4">
            <h3 className="font-serif text-xl font-bold">{form.id ? 'Edit address' : 'Add new address'}</h3>
            <DeliveryAddressForm key={form.id || 'new'} address={form} pending={checking} onSave={(address) => void selectLocation(address, true)} onCancel={() => showForm(null)} />
          </section>
        ) : (
          <>
            <DeliveryLocationSearch busy={checking || Boolean(deleting)} onSelect={selectLocation} />
            {delivery.zone && (
              <p className="flex items-start gap-2 text-sm text-forest">
                <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <span>Current location · {[delivery.zone.label, delivery.zone.city, delivery.zone.pincode].filter(Boolean).join(', ')}</span>
              </p>
            )}
            <SavedDeliveryAddresses
              addresses={addressBook.addresses}
              activeId={delivery.zone?.addressId}
              pending={checking || Boolean(deleting)}
              onSelect={selectLocation}
              onAdd={() => showForm({ ...delivery.zone, label: 'Home', street: '' })}
              onEdit={showForm}
              onDelete={setDeleting}
            />
            {deleting && (
              <section aria-label="Confirm address deletion" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-white p-3">
                <p className="text-sm font-semibold">Delete {deleting.label} address?</p>
                <div className="flex gap-2 text-sm font-semibold">
                  <button type="button" onClick={() => setDeleting(null)} className="rounded-lg px-3 py-2 text-forest hover:bg-cream">Cancel</button>
                  <button type="button" onClick={removeAddress} className="rounded-lg bg-red-700 px-3 py-2 text-white hover:bg-red-800">Delete address</button>
                </div>
              </section>
            )}
          </>
        )}
      </section>
    </dialog>
  );
}
