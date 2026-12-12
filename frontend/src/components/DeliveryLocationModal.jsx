import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import PincodeCheck from './PincodeCheck';

export default function DeliveryLocationModal({ delivery, onSelect, onClose }) {
  const dialogRef = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog ref={dialogRef} aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }} className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-warm bg-cream p-0 shadow-xl backdrop:bg-black/55">
      <section className="p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id={titleId} className="font-serif text-2xl font-bold">Delivery location</h2>
          <button type="button" onClick={onClose} aria-label="Close delivery location" className="rounded-full p-2 hover:bg-stone-100"><X className="size-5" /></button>
        </div>
        <PincodeCheck delivery={delivery} onSelect={onSelect} onDone={onClose} />
      </section>
    </dialog>
  );
}
