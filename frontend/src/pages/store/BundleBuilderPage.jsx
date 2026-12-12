import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, PackagePlus, Plus, X } from 'lucide-react';
import ProductGridSkeleton from '../../components/ProductGridSkeleton';
import ProductImage from '../../components/ProductImage';
import { bundleDiscountPaise, bundleDiscountPercent, bundleSize } from '../../utils/bundle';
import { formatRupees } from '../../utils/currency';
import { productMatchesSearch } from '../../utils/productSearch';

export default function BundleBuilderPage({ products, cart, isLoading, catalogError, onAddBundle }) {
  const [params] = useSearchParams();
  const [selection, select] = useState(() => {
    const productKey = params.get('product');
    return productKey ? [productKey] : [];
  });
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const catalog = new Map(products.flatMap((product) => [[String(product.id), product], [product.sku, product]]));
  const selected = selection.map((id) => catalog.get(id)).filter(Boolean);
  const selectedSkus = selected.map(({ sku }) => sku);
  const hasStock = (product) => product.available_stock > (cart.find(({ id }) => id === product.id)?.quantity ?? 0);
  const ready = selected.length === bundleSize && selected.every(hasStock);
  const canAdd = ready && selected.every((product) => !product.preview);
  const subtotalPaise = selected.reduce((sum, product) => sum + Math.round(product.price * 100), 0);
  const savings = ready ? bundleDiscountPaise(subtotalPaise) : 0;
  const visible = products.filter((product) => productMatchesSearch(product, query));

  function toggle(sku) {
    setError('');
    select(selectedSkus.includes(sku)
      ? selectedSkus.filter((entry) => entry !== sku)
      : [...selectedSkus, sku].slice(0, bundleSize));
  }

  function addBundle() {
    if (!canAdd || !onAddBundle(selected.map(({ id }) => id))) {
      setError('Stock changed. Choose three available products to continue.');
      return;
    }
    select([]);
    setError('');
  }

  return (
    <main className="mx-auto max-w-7xl px-4 pb-56 pt-6 sm:px-6 md:pb-10 lg:px-8">
      <Link to="/" className="inline-flex items-center gap-2 text-sm font-semibold text-forest hover:underline">
        <ArrowLeft className="size-4" aria-hidden="true" /> Back to the shop
      </Link>
      <header className="my-5 rounded-2xl bg-forest px-5 py-7 text-cream sm:px-8">
        <h1 className="font-serif text-3xl font-bold sm:text-5xl">Build Your Own Bundle</h1>
        <p className="mt-2 max-w-xl text-sm sm:text-base">Pick three different products from the shop and save {bundleDiscountPercent}% on the whole bundle.</p>
      </header>

      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(16rem,19rem)] lg:gap-8">
        <section aria-label="Choose bundle products">
          <label className="mb-4 block text-sm font-semibold text-ink">
            Find a product
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} className="mt-1 block w-full rounded-lg border border-warm bg-white px-3 py-2.5" />
          </label>
          {isLoading ? <ProductGridSkeleton /> : visible.length > 0 ? (
            <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3">
              {visible.map((product) => {
                const picked = selectedSkus.includes(product.sku);
                const available = hasStock(product);
                return (
                  <li key={product.id} className="min-w-0">
                    <button type="button" aria-pressed={picked} disabled={!picked && (!available || selected.length === bundleSize)} onClick={() => toggle(product.sku)} className="flex h-full w-full flex-col overflow-hidden rounded-xl border border-warm bg-white text-left hover:border-forest disabled:opacity-65 aria-pressed:border-forest aria-pressed:ring-1 aria-pressed:ring-forest">
                      <ProductImage src={product.image_url} className="aspect-[4/3] w-full" />
                      <span className="flex w-full flex-1 flex-col p-3">
                        <span className="break-words font-semibold text-ink">{product.name}</span>
                        <span className="mt-1 text-sm text-stone-600">{formatRupees(product.price)}</span>
                        {product.description && <span className="mt-1 line-clamp-2 text-xs text-stone-600">{product.description}</span>}
                        <span className="mt-auto flex items-center gap-1 pt-2 text-xs font-semibold text-forest">
                          {picked ? 'Selected' : !available ? 'Unavailable' : <><Plus className="size-4" aria-hidden="true" /> Select</>}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : !catalogError && <p className="rounded-xl border border-warm bg-white p-5 text-stone-600">{query ? 'No products match your search.' : 'No products are available yet.'}</p>}
        </section>

        <aside aria-labelledby="bundle-tray-title" className="fixed inset-x-0 bottom-0 z-30 max-h-[55dvh] self-start overflow-y-auto rounded-t-xl border border-warm bg-cream p-3 shadow-md sm:p-4 md:sticky md:inset-x-auto md:bottom-auto md:top-24 md:max-h-none md:rounded-xl">
          <div className="flex items-baseline justify-between gap-2">
            <h2 id="bundle-tray-title" className="font-serif text-xl font-bold text-ink">Your bundle</h2>
            <p className="text-xs font-semibold text-forest" role="status">{selected.length} of {bundleSize} selected</p>
          </div>
          <ol className="mt-2 grid grid-cols-3 gap-2 md:mt-3">
            {Array.from({ length: bundleSize }, (_, index) => {
              const product = selected[index];
              return (
                <li key={index} className="relative min-w-0">
                  {product ? (
                    <>
                      <ProductImage src={product.image_url} className="mx-auto h-10 w-full rounded-lg border border-warm sm:h-14" />
                      <button type="button" aria-label={`Remove ${product.name} from bundle`} onClick={() => toggle(product.sku)} className="absolute right-0 top-0 grid size-7 place-items-center rounded-full border border-warm bg-white text-forest hover:bg-cream">
                        <X className="size-4" aria-hidden="true" />
                      </button>
                      <p className="mt-1 truncate text-xs font-medium text-ink" title={product.name}>{product.name}</p>
                    </>
                  ) : (
                    <div className="grid h-10 place-items-center rounded-lg border border-dashed border-warm text-xs text-stone-600 sm:h-14">
                      <span>Slot {index + 1}</span>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
          {selected.some((product) => !hasStock(product)) && <p className="mt-2 text-xs text-red-800">Remove unavailable products to complete your bundle.</p>}
          {error && <p role="alert" className="mt-2 text-sm text-red-800">{error}</p>}
          <div className="mt-2 flex flex-wrap justify-between gap-x-3 gap-y-1 text-sm md:mt-4" aria-live="polite">
            {ready && <p className="font-semibold text-forest">Save {formatRupees(savings / 100)}</p>}
            <p className="font-bold text-ink">
              {ready ? 'Bundle total' : 'Selected total'} {formatRupees((subtotalPaise - savings) / 100)}
            </p>
          </div>
          <button type="button" onClick={addBundle} disabled={!canAdd} className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-forest px-3 py-2.5 text-sm font-semibold text-white hover:bg-forest-hover disabled:opacity-55">
            <PackagePlus className="size-4" aria-hidden="true" /> {ready && !canAdd ? 'Waiting for live stock' : 'Add Bundle to Cart'}
          </button>
        </aside>
      </div>
    </main>
  );
}
