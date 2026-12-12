export default function ProductGridSkeleton({ label = 'Loading products…' }) {
  return (
    <div role="status">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 sm:gap-5">
        {[1, 2, 3, 4].map((key) => (
          <div key={key} className="overflow-hidden rounded-xl border border-warm bg-white">
            <div className="aspect-square animate-pulse bg-stone-100 motion-reduce:animate-none" />
            <div className="space-y-3 p-3 motion-safe:animate-pulse">
              <div className="h-3 w-4/5 rounded bg-stone-100" />
              <div className="h-3 w-1/3 rounded bg-stone-100" />
              <div className="h-9 rounded bg-blue-50" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
