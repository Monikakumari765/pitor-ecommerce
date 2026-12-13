import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

const paymentMethods = [
  { id: 'upi', label: 'UPI / QR' },
  { id: 'card', label: 'Card' },
  { id: 'netbanking', label: 'NetBanking' },
];

const qrCells = [
  1, 1, 1, 0, 1, 1, 0, 1, 0, 1,
  1, 1, 0, 1, 0, 0, 1, 1, 0, 1,
  1, 0, 1, 1, 1, 1, 0, 0, 1, 0,
  0, 1, 1, 0, 1, 1, 0, 1, 1, 1,
  1, 0, 0, 1, 1,
];

export default function RazorpayMockModal({
  order,
  isProcessing = false,
  error = '',
  onClose,
  onSuccess,
  onFailure,
}) {
  const [activeMethod, setActiveMethod] = useState('upi');
  const dialogRef = useRef(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  const selectTabWithKeyboard = (event, index) => {
    const lastTab = paymentMethods.length - 1;
    let nextIndex;
    switch (event.key) {
      case 'ArrowLeft':
        nextIndex = index === 0 ? lastTab : index - 1;
        break;
      case 'ArrowRight':
        nextIndex = index === lastTab ? 0 : index + 1;
        break;
      case 'Home':
        nextIndex = 0;
        break;
      case 'End':
        nextIndex = lastTab;
        break;
      default:
        return;
    }
    event.preventDefault();
    const nextMethod = paymentMethods[nextIndex].id;
    setActiveMethod(nextMethod);
    dialogRef.current.querySelector(`#razorpay-tab-${nextMethod}`).focus();
  };
  const amount = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
  }).format(order.amount / 100);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="razorpay-modal-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!isProcessing) onClose();
      }}
      className="mobile-sheet m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-3xl overflow-y-auto rounded-2xl bg-white shadow-2xl backdrop:bg-slate-950/60"
    >
      <header className="flex items-center justify-between border-b border-gray-100 px-5 py-4 sm:px-7">
        <h2 id="razorpay-modal-title" className="text-xl font-bold tracking-tight text-slate-900">Pitor Store</h2>
        <div className="flex items-center gap-2 sm:gap-4">
          <span className="rounded-full bg-amber-100 px-3 py-1 text-[10px] font-extrabold tracking-wider text-amber-800">
            TEST / MOCK MODE
          </span>
          <button
            type="button"
            aria-label="Close checkout"
            disabled={isProcessing}
            onClick={onClose}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </header>

      <div className="grid md:grid-cols-[220px_1fr]">
        <aside className="border-b border-gray-100 bg-slate-50 p-5 md:border-b-0 md:border-r sm:p-7">
          <p className="text-sm font-medium text-slate-500">Amount to pay</p>
          <p className="mt-1 text-3xl font-bold text-slate-900">{amount}</p>
          <p className="mt-2 text-xs text-slate-500">Order #{order.id}</p>
          <div className="mt-6 rounded-xl border border-blue-100 bg-blue-50 p-3 text-xs leading-relaxed text-blue-900">
            Use the test details below to simulate a payment. No money will be charged.
          </div>
        </aside>

        <div className="p-5 sm:p-7">
          <h3 className="text-lg font-bold text-slate-900">
            Choose a payment method
          </h3>
          <div role="tablist" aria-label="Payment methods" className="mt-4 grid grid-cols-3 gap-2">
            {paymentMethods.map((method, index) => (
              <button
                key={method.id}
                type="button"
                id={`razorpay-tab-${method.id}`}
                role="tab"
                aria-controls="razorpay-method-details"
                tabIndex={activeMethod === method.id ? 0 : -1}
                onKeyDown={(event) => selectTabWithKeyboard(event, index)}
                aria-selected={activeMethod === method.id}
                onClick={() => setActiveMethod(method.id)}
                className={`rounded-lg border px-2 py-2.5 text-xs font-semibold transition sm:text-sm ${
                  activeMethod === method.id
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                }`}
              >
                {method.label}
              </button>
            ))}
          </div>

          <div
            id="razorpay-method-details"
            role="tabpanel"
            aria-labelledby={`razorpay-tab-${activeMethod}`}
            className="mt-5 min-h-36 rounded-xl border border-gray-200 p-4"
          >
            {activeMethod === 'upi' && (
              <div className="grid items-center gap-4 sm:grid-cols-[1fr_auto]">
                <label className="block text-sm font-medium text-slate-700">
                  UPI ID
                  <input
                    readOnly
                    value="success@razorpay"
                    className="mt-1.5 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500"
                  />
                </label>
                <div className="mx-auto grid h-24 w-24 grid-cols-7 gap-0.5 border-4 border-white bg-[#fff] p-1 shadow sm:mx-0" role="img" aria-label="Illustration of a test UPI QR code">
                  {Array.from({ length: 49 }, (_, index) => (
                    <span
                      key={index}
                      className={qrCells[index % qrCells.length] ? 'bg-black' : ''}
                    />
                  ))}
                </div>
              </div>
            )}
            {activeMethod === 'card' && (
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-xs font-medium text-slate-600 sm:col-span-3">
                  Card number
                  <input readOnly value="4111 1111 1111 1111" className="mt-1 block w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-slate-800" />
                </label>
                <label className="text-xs font-medium text-slate-600">
                  Name on card
                  <input readOnly value="PITOR TEST" className="mt-1 block w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-slate-800" />
                </label>
                <label className="text-xs font-medium text-slate-600">
                  Expiry
                  <input readOnly value="12/30" className="mt-1 block w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-slate-800" />
                </label>
                <label className="text-xs font-medium text-slate-600">
                  CVV
                  <input readOnly value="123" className="mt-1 block w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-slate-800" />
                </label>
              </div>
            )}
            {activeMethod === 'netbanking' && (
              <label className="block text-sm font-medium text-slate-700">
                Select your bank
                <select className="mt-1.5 w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm">
                  <option>HDFC Bank</option>
                  <option>ICICI Bank</option>
                  <option>State Bank of India</option>
                  <option>Axis Bank</option>
                </select>
              </label>
            )}
          </div>

          {error && (
            <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled={isProcessing}
              onClick={onSuccess}
              className="rounded-lg bg-blue-600 px-4 py-3 text-sm font-bold text-white hover:bg-blue-700 disabled:cursor-wait disabled:opacity-60"
            >
              {isProcessing ? 'Processing…' : 'Pay Now (Success)'}
            </button>
            <button
              type="button"
              disabled={isProcessing}
              onClick={onFailure}
              className="rounded-lg border border-gray-300 px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-gray-50 disabled:cursor-wait disabled:opacity-60"
            >
              Simulate Failure
            </button>
          </div>

        </div>
      </div>
    </dialog>
  );
}
