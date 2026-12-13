import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { storefrontCategories } from '../data/storefrontCategories';
import { catalogPriceRanges, emptyCatalogFilters } from '../utils/catalogFilters';
import styles from './CatalogToolbar.module.css';

export default function CatalogFilterDrawer({ filters, countResults, onApply, onClose }) {
  const dialogRef = useRef(null);
  const [draft, setDraft] = useState(filters);
  const pieceCount = countResults(draft);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  function closeDrawer() {
    dialogRef.current.close();
    onClose();
  }

  function toggleCategory(slug) {
    setDraft((current) => ({
      ...current,
      categories: current.categories.includes(slug)
        ? current.categories.filter((category) => category !== slug)
        : [...current.categories, slug],
    }));
  }

  return (
    <dialog
      ref={dialogRef}
      className={styles.drawer}
      aria-labelledby="catalog-filters-title"
      onCancel={(event) => {
        event.preventDefault();
        closeDrawer();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) closeDrawer();
      }}
    >
      <form className={styles.drawerForm} onSubmit={(event) => {
        event.preventDefault();
        onApply(draft);
        closeDrawer();
      }}>
        <header className={styles.drawerHeader}>
          <h2 id="catalog-filters-title">Catalog filters</h2>
          <button type="button" className={styles.close} aria-label="Close filters" onClick={closeDrawer}>
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        <div className={styles.drawerBody}>
          <fieldset>
            <legend>Categories</legend>
            {storefrontCategories.map(({ slug, label }) => (
              <label key={slug}>
                <input type="checkbox" checked={draft.categories.includes(slug)} onChange={() => toggleCategory(slug)} />
                {label}
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>Price Range</legend>
            {[{ value: '', label: 'Any price' }, ...catalogPriceRanges].map(({ value, label }) => (
              <label key={value}>
                <input
                  type="radio"
                  name="catalog-price"
                  value={value}
                  checked={draft.price === value}
                  onChange={() => setDraft({ ...draft, price: value })}
                />
                {label}
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>Availability</legend>
            <label>
              <input type="checkbox" checked={draft.inStock} onChange={(event) => setDraft({ ...draft, inStock: event.target.checked })} />
              In Stock Only
            </label>
          </fieldset>
          <fieldset>
            <legend>Minimum Rating</legend>
            <label>
              <input type="checkbox" checked={draft.highlyRated} onChange={(event) => setDraft({ ...draft, highlyRated: event.target.checked })} />
              4★ &amp; Above
            </label>
          </fieldset>
        </div>
        <footer className={styles.drawerFooter}>
          <button type="button" className={styles.reset} onClick={() => setDraft(emptyCatalogFilters)}>Reset All</button>
          <button type="submit" className={styles.apply}>Show {pieceCount} {pieceCount === 1 ? 'Piece' : 'Pieces'}</button>
        </footer>
      </form>
    </dialog>
  );
}
