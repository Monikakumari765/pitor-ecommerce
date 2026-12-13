import { useEffect, useRef, useState } from 'react';
import { Clock, Search, Sparkles, X } from 'lucide-react';
import ProductImage from './ProductImage';
import { formatRupees } from '../utils/currency';
import styles from './StoreSearch.module.css';

const featuredSearchSkus = ['PIT-AW-01', 'FASH-201', 'HOME-301', 'CARE-501', 'PIT-HOME-001', 'PIT-EC-01'];

function trendingSearches(products) {
  const featured = featuredSearchSkus.map((sku) => products.find((product) => product.sku === sku)?.name);
  return [...new Set([...featured, ...products.map((product) => product.name)].filter(Boolean))].slice(0, 6);
}

export default function StoreSearch({
  inputRef,
  query,
  products,
  suggestions,
  recentSearches,
  onChange,
  onClearQuery,
  onClearHistory,
  onSearch,
  onSelectProduct,
}) {
  const rootRef = useRef(null);
  const submitRef = useRef(null);
  const [open, setOpen] = useState(false);
  const trending = open ? trendingSearches(products) : [];
  const showPanel = open && (suggestions.length > 0 || recentSearches.length > 0 || trending.length > 0);

  useEffect(() => {
    if (!open) return undefined;
    function closeOnOutsidePointer(event) {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer);
  }, [open]);

  function selectSearch(term) {
    submitRef.current?.focus({ preventScroll: true });
    onSearch(term, true);
    setOpen(false);
  }

  return (
    <div
      id="store-search"
      ref={rootRef}
      role="search"
      className={`relative mx-auto mb-5 w-full min-w-0 max-w-3xl scroll-mt-28 ${showPanel ? 'z-30' : ''}`}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        event.preventDefault();
        event.stopPropagation();
        inputRef.current?.focus({ preventScroll: true });
        setOpen(false);
      }}
    >
      <form className={styles.form} onSubmit={(event) => {
        event.preventDefault();
        onSearch(query);
        setOpen(false);
      }}>
        <Search aria-hidden="true" className="size-5 shrink-0 text-forest" />
        <input
          id="shop-search-input"
          ref={inputRef}
          type="search"
          aria-label="Search products"
          aria-controls={showPanel ? 'catalog store-search-suggestions' : 'catalog'}
          autoComplete="off"
          value={query}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(event) => {
            onChange(event.target.value);
            setOpen(true);
          }}
          placeholder="Search curated pieces, categories, essentials..."
          className={styles.input}
        />
        {query ? (
          <button type="button" aria-label="Clear search" className={styles.clearQuery} onClick={() => {
            onClearQuery();
            inputRef.current?.focus({ preventScroll: true });
            setOpen(true);
          }}>
            <X aria-hidden="true" className="size-4" />
          </button>
        ) : (
          <kbd aria-hidden="true" className="hidden rounded-md border border-warm px-2 py-1 text-xs text-stone-600 sm:block">/</kbd>
        )}
        <button type="submit" ref={submitRef} className={styles.submit}>Search</button>
      </form>
      {showPanel && (
        <div id="store-search-suggestions" className={styles.panel}>
          {suggestions.length > 0 && (
            <section aria-labelledby="store-search-products">
              <h2 id="store-search-products" className={styles.heading}>
                <Search size={15} aria-hidden="true" /> Matching products
              </h2>
              <ul className={styles.results}>
                {suggestions.map((product) => (
                  <li key={product.id}>
                    <button type="button" className={styles.product} onClick={() => {
                      submitRef.current?.focus({ preventScroll: true });
                      setOpen(false);
                      onSelectProduct(product);
                    }}>
                      <ProductImage src={product.image_url} className="size-10 shrink-0 rounded-md" />
                      <span className={styles.productName}>{product.name}</span>
                      <span className={styles.price}>{formatRupees(product.price)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {recentSearches.length > 0 && (
            <section aria-labelledby="store-search-recent">
              <div className={styles.sectionHeader}>
                <h2 id="store-search-recent" className={styles.heading}>
                  <Clock size={15} aria-hidden="true" /> Recent searches
                </h2>
                <button type="button" aria-label="Clear recent searches" className={styles.clearHistory} onClick={() => {
                  inputRef.current?.focus({ preventScroll: true });
                  onClearHistory();
                }}>Clear</button>
              </div>
              <ul className={styles.pills}>
                {recentSearches.map((term) => (
                  <li key={term}><button type="button" className={styles.pill} onClick={() => selectSearch(term)}>{term}</button></li>
                ))}
              </ul>
            </section>
          )}
          {trending.length > 0 && (
            <section aria-labelledby="store-search-trending">
              <h2 id="store-search-trending" className={styles.heading}>
                <Sparkles size={15} aria-hidden="true" /> Trending &amp; Popular Searches
              </h2>
              <ul className={styles.pills}>
                {trending.map((term) => (
                  <li key={term}>
                    <button type="button" className={styles.pill} onClick={() => selectSearch(term)}>
                      <Search size={13} aria-hidden="true" /> <span>{term}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
