import { formatRupees } from '../utils/currency';

const statusStyles = {
  Received: 'bg-blue-50 text-forest',
  Sourcing: 'bg-amber-50 text-amber-800',
  Available: 'bg-emerald-50 text-emerald-950',
};
const dateFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' });

export default function ProductRequestCard({ request }) {
  const createdAt = new Date(request.created_at);
  return (
    <article className="rounded-store border border-warm bg-paper p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="min-w-0 font-serif text-xl font-semibold text-ink [overflow-wrap:anywhere]">{request.product_name}</h3>
        <span className={`max-w-full rounded-store px-2 py-1 text-xs font-semibold ${request.pending ? 'bg-cream text-stone-700' : statusStyles[request.status]}`}>
          {request.pending ? 'Saved on this device' : request.status}
        </span>
      </div>
      <p className="mt-2 text-sm text-stone-700">{request.category}{request.max_budget != null && ` · Up to ${formatRupees(request.max_budget)}`}</p>
      {request.details && <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-stone-700 [overflow-wrap:anywhere]">{request.details}</p>}
      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-warm pt-3 text-xs text-stone-600">
        <span className="break-all">{request.contact_email}</span>
        {Number.isFinite(createdAt.getTime()) && <time dateTime={request.created_at}>{dateFormat.format(createdAt)}</time>}
      </div>
    </article>
  );
}
