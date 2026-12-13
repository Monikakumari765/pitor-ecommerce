import { useEffect, useState } from 'react';
import { createCoupon, fetchCoupons } from '../../services/api';

const emptyForm = {
  code: '',
  discount_type: 'PERCENTAGE',
  discount_value: '',
  min_order_amount: '',
  max_uses: '',
  expires_at: '',
  active: true,
};

const formatRupees = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
}).format;

const formatExpiry = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
}).format;

const inputClassName = 'mt-1.5 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm';

function describeStatus(coupon) {
  if (!coupon.active) return 'Inactive';
  if (new Date(coupon.expires_at).getTime() <= Date.now()) return 'Expired';
  if (coupon.used_count >= coupon.max_uses) return 'Limit reached';
  return 'Active';
}

export default function AdminCoupons() {
  const [coupons, setCoupons] = useState([]);
  const [loadVersion, setLoadVersion] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [createdCode, setCreatedCode] = useState('');

  useEffect(() => {
    let current = true;
    void fetchCoupons()
      .then((result) => {
        if (current) setCoupons(result);
      })
      .catch((error) => {
        if (current) setLoadError(error.response?.data?.error || 'Could not load promo codes.');
      })
      .finally(() => {
        if (current) setIsLoading(false);
      });
    return () => { current = false; };
  }, [loadVersion]);

  const handleChange = (event) => {
    const { name, type, value, checked } = event.target;
    setForm((previous) => ({ ...previous, [name]: type === 'checkbox' ? checked : value }));
  };

  const handleCreate = async (event) => {
    event.preventDefault();
    if (isSubmitting || isLoading) return;
    setIsSubmitting(true);
    setFormError('');
    setCreatedCode('');
    try {
      const coupon = await createCoupon({
        ...form,
        discount_value: Number(form.discount_value),
        min_order_amount: Number(form.min_order_amount),
        max_uses: Number(form.max_uses),
        expires_at: new Date(form.expires_at).toISOString(),
      });
      setCoupons((previous) => [coupon, ...previous]);
      setForm(emptyForm);
      setCreatedCode(coupon.code);
    } catch (error) {
      setFormError(error.response?.data?.error || 'Could not create the promo code.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const isPercentage = form.discount_type === 'PERCENTAGE';
  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-xl border border-warm bg-white">
        <div className="flex items-center justify-between gap-3 border-b border-gray-100 px-5 py-4">
          <h2 className="font-serif font-bold text-ink">Promo codes</h2>
          <button
            type="button"
            disabled={isLoading || isSubmitting}
            onClick={() => {
              setIsLoading(true);
              setLoadError('');
              setLoadVersion((version) => version + 1);
            }}
            className="rounded-lg border border-warm px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            Refresh
          </button>
        </div>
        {loadError && <p role="alert" className="px-5 py-4 text-sm text-red-700">{loadError}</p>}
        {isLoading ? (
          <p role="status" className="px-5 py-4 text-sm text-gray-500">Loading promo codes…</p>
        ) : coupons.length > 0 ? (
          <div role="region" tabIndex={0} aria-label="Coupons table" className="max-w-full overflow-x-auto overscroll-x-contain">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 text-gray-600">
                <tr>
                  {['Code', 'Discount', 'Minimum subtotal', 'Usage', 'Expires', 'Status'].map((label) => (
                    <th key={label} scope="col" className="whitespace-nowrap px-5 py-3 font-semibold">{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {coupons.map((coupon) => {
                  const status = describeStatus(coupon);
                  return (
                    <tr key={coupon.id} className="text-gray-700">
                      <th scope="row" className="break-all px-5 py-4 font-semibold text-ink">{coupon.code}</th>
                      <td className="whitespace-nowrap px-5 py-4">
                        {coupon.discount_type === 'PERCENTAGE' ? `${coupon.discount_value}%` : formatRupees(coupon.discount_value)}
                      </td>
                      <td className="whitespace-nowrap px-5 py-4">{formatRupees(coupon.min_order_amount)}</td>
                      <td className="whitespace-nowrap px-5 py-4">
                        <span>{coupon.used_count} / {coupon.max_uses}</span>
                        <progress
                          aria-label={`${coupon.code} usage`}
                          value={coupon.used_count}
                          max={coupon.max_uses}
                          className="mt-1 block h-2 w-24 accent-blue-600"
                        />
                      </td>
                      <td className="whitespace-nowrap px-5 py-4">{formatExpiry(new Date(coupon.expires_at))}</td>
                      <td className={`whitespace-nowrap px-5 py-4 font-medium ${status === 'Active' ? 'text-green-700' : 'text-gray-600'}`}>
                        {status}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : !loadError && (
          <p className="px-5 py-4 text-sm text-gray-500">No promo codes yet.</p>
        )}
      </section>

      <section className="rounded-xl border border-warm bg-white p-5">
        <h2 className="font-serif font-bold text-ink">Create a promo code</h2>
        <form onSubmit={handleCreate} className="mt-4">
          <fieldset disabled={isSubmitting} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-sm font-medium text-gray-700">
              Code
              <input
                required name="code" maxLength={50} pattern="[A-Za-z0-9_\-]+"
                value={form.code} onChange={handleChange} className={inputClassName}
              />
            </label>
            <label className="text-sm font-medium text-gray-700">
              Discount type
              <select name="discount_type" value={form.discount_type} onChange={handleChange} className={inputClassName}>
                <option value="PERCENTAGE">Percentage</option>
                <option value="FIXED">Fixed amount</option>
              </select>
            </label>
            <label className="text-sm font-medium text-gray-700">
              {isPercentage ? 'Discount (%)' : 'Discount (₹)'}
              <input
                required name="discount_value" type="number" min="0.01" step="0.01" max={isPercentage ? 100 : 99999999.99}
                value={form.discount_value} onChange={handleChange} className={inputClassName}
              />
            </label>
            <label className="text-sm font-medium text-gray-700">
              Minimum subtotal (₹)
              <input
                name="min_order_amount" type="number" min="0" step="0.01" max="99999999.99" placeholder="0"
                value={form.min_order_amount} onChange={handleChange} className={inputClassName}
              />
            </label>
            <label className="text-sm font-medium text-gray-700">
              Maximum uses
              <input
                required name="max_uses" type="number" min="1" step="1" max="2147483647"
                value={form.max_uses} onChange={handleChange} className={inputClassName}
              />
            </label>
            <label className="text-sm font-medium text-gray-700">
              Expires at (local time)
              <input
                required name="expires_at" type="datetime-local"
                value={form.expires_at} onChange={handleChange} className={inputClassName}
              />
            </label>
            <label className="flex items-center gap-2 text-sm font-medium text-gray-700">
              <input type="checkbox" name="active" checked={form.active} onChange={handleChange} />
              Active
            </label>
          </fieldset>
          {formError && <p role="alert" className="mt-4 text-sm text-red-700">{formError}</p>}
          {createdCode && <p role="status" className="mt-4 text-sm text-green-700">Created {createdCode}.</p>}
          <button
            type="submit"
            disabled={isSubmitting || isLoading}
            className="mt-5 rounded-lg bg-forest px-4 py-2.5 text-sm font-semibold text-white hover:bg-forest-hover disabled:opacity-60"
          >
            {isSubmitting ? 'Creating…' : 'Create promo code'}
          </button>
        </form>
      </section>
    </div>
  );
}
