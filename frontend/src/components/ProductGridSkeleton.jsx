export default function ProductGridSkeleton({ label = 'Loading products…', view = 'grid', gridClassName }) {
  const listView = view === 'list';
  return (
    <div role="status">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className={gridClassName ?? (listView ? 'store-catalog-list' : 'store-catalog-grid')}>
        {[1, 2, 3, 4].map((key) => (
          <div key={key} className={`overflow-hidden rounded-md border border-warm bg-white ${listView ? 'min-[480px]:grid min-[480px]:grid-cols-[25%_1fr]' : ''}`}>
            <div className="aspect-[4/3] animate-pulse bg-stone-100 motion-reduce:animate-none" />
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
