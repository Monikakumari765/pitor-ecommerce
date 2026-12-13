import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, X } from 'lucide-react';
import ProductRequestCard from './ProductRequestCard';
import Toast from './Toast';
import styles from './ProductRequestModal.module.css';

const categories = ['Apparel & Wardrobe', 'Everyday Carry & Accessories', 'Home & Living', 'Wellness & Personal Care', 'Other'];

export default function ProductRequestModal({ prefill, accountEmail, onClose, submitRequest, requests, toast, notify }) {
  const dialogRef = useRef(null);
  const confirmationRef = useRef(null);
  const submittingRef = useRef(false);
  const titleId = useId();
  const [productName, setProductName] = useState(prefill?.name?.slice(0, 160) ?? '');
  const [category, setCategory] = useState(categories.includes(prefill?.category) ? prefill.category : 'Other');
  const [budget, setBudget] = useState('');
  const [details, setDetails] = useState('');
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const summary = submitted && (requests.find(({ id }) => id === submitted.id) ?? submitted);
  const confirmed = Boolean(summary && !summary.pending);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  useEffect(() => {
    if (submitted) confirmationRef.current?.focus();
  }, [submitted]);

  function close() {
    if (!submittingRef.current) onClose();
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submittingRef.current || submitted) return;
    const name = productName.trim();
    if (!name) {
      setError('Enter the name of the product you’re looking for.');
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    setError('');
    try {
      const result = await submitRequest({
        product_name: name,
        category,
        max_budget: budget === '' ? null : Number(budget),
        details: details.trim(),
        contact_email: (accountEmail || email).trim(),
      });
      setSubmitted(result);
      notify(result.pending ? 'Product request saved.' : 'Product request received.');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <dialog ref={dialogRef} className={`mobile-sheet ${styles.dialog}`} aria-labelledby={titleId} onCancel={(event) => {
      event.preventDefault();
      close();
    }}>
      <div className="flex items-start justify-between gap-4 border-b border-warm px-5 py-4 sm:px-7">
        <h2 id={titleId} ref={confirmationRef} tabIndex={summary ? -1 : undefined} className={`font-serif text-2xl font-semibold sm:text-3xl ${styles.headline}`}>
          {summary ? confirmed ? 'Request received' : 'Request saved' : 'Request a Product'}
        </h2>
        <button type="button" onClick={close} disabled={submitting} aria-label="Close product request" className="rounded-store p-2 text-forest hover:bg-cream disabled:opacity-50">
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
      {summary ? (
        <div className="space-y-4 px-5 py-5 sm:px-7">
          <p className="flex items-start gap-2 text-sm text-stone-700">
            <CheckCircle2 className="size-5 shrink-0 text-forest" aria-hidden="true" />
            {confirmed ? 'You can track this request in My Product Requests.' : 'Your request is saved on this device. We’ll send it when you reconnect.'}
          </p>
          <ProductRequestCard request={summary} />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link to="/account/product-requests" onClick={onClose} className="text-sm font-semibold text-forest underline underline-offset-4">My Product Requests</Link>
            <button type="button" onClick={onClose} className={styles.primary}>Done</button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="px-5 py-5 sm:px-7">
          <fieldset disabled={submitting} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="text-sm font-semibold sm:col-span-2">
              What are you looking for?
              <input autoFocus required maxLength={160} value={productName} onChange={(event) => setProductName(event.target.value)} className={styles.field} />
            </label>
            <label className="text-sm font-semibold">
              Category
              <select value={category} onChange={(event) => setCategory(event.target.value)} className={styles.field}>
                {categories.map((option) => <option key={option}>{option}</option>)}
              </select>
            </label>
            <label className="text-sm font-semibold">
              Max budget in ₹ <span className="font-normal text-stone-600">(optional)</span>
              <input type="number" inputMode="decimal" min="0.01" max="1000000" step="0.01" value={budget} onChange={(event) => setBudget(event.target.value)} className={styles.field} />
            </label>
            <label className="text-sm font-semibold sm:col-span-2">
              Additional details or reference link
              <textarea rows={3} maxLength={2000} value={details} onChange={(event) => setDetails(event.target.value)} placeholder="Size, colour, material, or an inspiration link" className={`${styles.field} resize-y`} />
            </label>
            <label className="text-sm font-semibold sm:col-span-2">
              Contact email
              <input required type="email" autoComplete="email" maxLength={320} value={accountEmail || email} readOnly={Boolean(accountEmail)} onChange={(event) => setEmail(event.target.value)} className={styles.field} />
            </label>
          </fieldset>
          {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
          <div className="mt-5 flex flex-wrap items-center justify-end gap-4">
            <button type="button" onClick={close} disabled={submitting} className="text-sm font-semibold text-forest underline underline-offset-4 disabled:opacity-50">Cancel</button>
            <button type="submit" disabled={submitting} className={`${styles.primary} disabled:opacity-50`}>{submitting ? 'Saving…' : 'Submit request'}</button>
          </div>
        </form>
      )}
      <Toast message={toast} />
    </dialog>
  );
}
