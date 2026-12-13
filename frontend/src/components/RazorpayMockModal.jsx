import { useEffect, useRef, useState } from 'react';
import { CreditCard, Landmark, LoaderCircle, ShieldCheck, Smartphone, X } from 'lucide-react';
import { formatRupees } from '../utils/currency';

const methods = [
  { id: 'upi', label: 'UPI', Icon: Smartphone },
  { id: 'card', label: 'Card', Icon: CreditCard },
  { id: 'netbanking', label: 'Netbanking', Icon: Landmark },
];
const banks = ['HDFC Bank', 'ICICI Bank', 'SBI', 'Axis Bank'];
const upiApps = [['GPay', 'gpay@test'], ['PhonePe', 'phonepe@test'], ['Paytm', 'paytm@test']];
const testCard = { number: '4111 •••• •••• 1111', expiry: '12/28', cvv: '123' };
const fieldClass = 'mt-1 block min-h-11 w-full min-w-0 rounded-md border border-warm bg-paper px-3 text-sm text-ink';
const optionClass = 'rounded-md border border-warm bg-paper px-3 py-2 text-sm font-semibold text-forest hover:border-forest';

export default function RazorpayMockModal({ order, isProcessing, error, onClose, onSubmit }) {
  const dialogRef = useRef(null);
  const [method, setMethod] = useState('upi');
  const [upiId, setUpiId] = useState('success@razorpay');
  const [cardFilled, setCardFilled] = useState(false);
  const [bank, setBank] = useState(banks[0]);
  const [outcome, setOutcome] = useState('success');
  const amount = formatRupees(order.amount / 100);
  const methodReady = method === 'upi' ? /^[a-z0-9._-]+@[a-z0-9._-]+$/i.test(upiId.trim()) : method !== 'card' || cardFilled;

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  function moveTab(event, index) {
    const last = methods.length - 1;
    const positions = { ArrowLeft: (index + last) % methods.length, ArrowRight: (index + 1) % methods.length, Home: 0, End: last };
    if (!Object.hasOwn(positions, event.key)) return;
    event.preventDefault();
    const next = methods[positions[event.key]].id;
    setMethod(next);
    dialogRef.current.querySelector(`#razorpay-tab-${next}`)?.focus();
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="razorpay-modal-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!isProcessing) onClose();
      }}
      className="mobile-sheet m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto overscroll-contain rounded-2xl border border-warm bg-paper text-ink shadow-xl backdrop:bg-black/65"
    >
      <header className="bg-[#1b1c18] p-4 text-[#f4f1ea] sm:p-6">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full border border-[#d4b982]/50 font-serif text-xl text-[#d4b982]" aria-hidden="true">P</span>
          <div className="min-w-0 flex-1">
            <h2 id="razorpay-modal-title" className="font-serif text-xl font-semibold">Pitor Editorial Marketplace</h2>
            <p className="mt-1 text-xs text-[#d4b982]">Razorpay Secure Checkout · Test mode</p>
          </div>
          <button type="button" aria-label="Close checkout" disabled={isProcessing} onClick={onClose} className="grid size-11 shrink-0 place-items-center rounded-md hover:bg-white/10 focus-visible:outline-white">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-2 border-t border-white/15 pt-3">
          <p className="min-w-0 break-all text-xs">Order {order.razorpay_order_id}</p>
          <p className="font-serif text-2xl font-bold tabular-nums">{amount}</p>
        </div>
      </header>

      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-warm bg-cream px-4 py-3 text-sm sm:px-6">
        <span className="font-semibold">Contact</span>
        {order.customer?.name && <span>{order.customer.name}</span>}
        <span className="min-w-0 break-all">{order.customer?.email}</span>
        {order.customer?.phone && <span>{order.customer.phone}</span>}
      </div>

      <form className="p-4 sm:p-6" onSubmit={(event) => {
        event.preventDefault();
        if (!isProcessing && (methodReady || outcome === 'failed')) onSubmit(method, outcome);
      }}>
        <fieldset disabled={isProcessing} className="min-w-0">
          <legend className="sr-only">Simulated payment details</legend>
          <div className="grid grid-cols-3 gap-1.5" role="tablist" aria-label="Payment methods">
            {methods.map(({ id, label, Icon }, index) => (
              <button
                key={id}
                id={`razorpay-tab-${id}`}
                type="button"
                role="tab"
                aria-controls="razorpay-method-details"
                aria-selected={method === id}
                tabIndex={method === id ? 0 : -1}
                onKeyDown={(event) => moveTab(event, index)}
                onClick={() => setMethod(id)}
                className={`flex min-h-11 min-w-0 flex-wrap items-center justify-center gap-1 rounded-md border px-1.5 text-xs font-semibold sm:px-3 sm:text-sm ${method === id ? 'border-forest bg-cream text-forest' : 'border-warm'}`}
              >
                <Icon size={15} aria-hidden="true" /> {label}
              </button>
            ))}
          </div>

          <div id="razorpay-method-details" role="tabpanel" aria-labelledby={`razorpay-tab-${method}`} className="mt-4 rounded-lg border border-warm p-3 sm:p-4">
            {method === 'upi' && (
              <div className="grid gap-3 min-[430px]:grid-cols-[1fr_auto]">
                <div className="min-w-0">
                  <label className="block text-sm font-medium">Test UPI ID
                    <input value={upiId} onChange={(event) => setUpiId(event.target.value)} autoComplete="off" maxLength={80} className={fieldClass} />
                  </label>
                  <div className="mt-2.5 flex flex-wrap gap-2" aria-label="Test UPI apps">
                    {upiApps.map(([label, address]) => (
                      <button key={label} type="button" aria-pressed={upiId === address} onClick={() => setUpiId(address)} className={optionClass}>{label}</button>
                    ))}
                  </div>
                </div>
                <figure className="mx-auto self-center text-center text-xs">
                  <img src={`${import.meta.env.BASE_URL}pitor-test-qr.png`} alt="QR code containing a Pitor test message" width="96" height="96" className="mx-auto rounded border border-warm" />
                  <figcaption className="mt-1">Demo QR</figcaption>
                </figure>
              </div>
            )}
            {method === 'card' && (
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm">Use the included test card.</p>
                  <button type="button" className={optionClass} onClick={() => setCardFilled(true)}>Fill Test Visa Card</button>
                </div>
                {Object.entries({ number: 'Card number', expiry: 'Expiry', cvv: 'CVV' }).map(([key, label]) => (
                  <label key={key} className={`text-sm ${key === 'number' ? 'col-span-2' : ''}`}>{label}
                    <input readOnly autoComplete="off" value={cardFilled ? testCard[key] : ''} className={fieldClass} />
                  </label>
                ))}
              </div>
            )}
            {method === 'netbanking' && (
              <label className="block text-sm font-medium">Select a test bank
                <select value={bank} onChange={(event) => setBank(event.target.value)} className={fieldClass}>
                  {banks.map((name) => <option key={name}>{name}</option>)}
                </select>
              </label>
            )}
          </div>
          <label className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-warm pt-3 text-sm">
            Simulate
            <select value={outcome} onChange={(event) => setOutcome(event.target.value)} className="min-h-11 rounded-md border border-warm bg-paper px-3">
              <option value="success">Success</option>
              <option value="failed">Payment Failed</option>
            </select>
          </label>
        </fieldset>

        {error && <p role="alert" className="mt-3 rounded-md border border-red-200 px-3 py-2 text-sm text-red-700">{error}</p>}
        {isProcessing && <p role="status" className="mt-3 flex items-center gap-2 text-sm"><LoaderCircle size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> Verifying payment with bank...</p>}
        <button type="submit" disabled={isProcessing || (outcome === 'success' && !methodReady)} className="mt-4 min-h-11 w-full rounded-md bg-forest px-4 py-2 font-semibold text-white hover:bg-forest-hover disabled:opacity-60">
          {isProcessing ? 'Verifying…' : `Pay ${amount}`}
        </button>
        <p className="mt-3 flex justify-center gap-1.5 text-center text-xs text-stone-600">
          <ShieldCheck size={15} className="shrink-0" aria-hidden="true" /> Simulated checkout. No money will be charged.
        </p>
      </form>
    </dialog>
  );
}
