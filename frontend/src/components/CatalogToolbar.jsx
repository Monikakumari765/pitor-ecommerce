import { useRef, useState } from 'react';
import { ArrowDownUp, ChevronDown, Grid2X2, List, SlidersHorizontal } from 'lucide-react';
import { catalogFilterCount } from '../utils/catalogFilters';
import CatalogFilterDrawer from './CatalogFilterDrawer';
import styles from './CatalogToolbar.module.css';

export default function CatalogToolbar({ filters, onApplyFilters, countResults, view, onChangeView, sort, onChangeSort }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const triggerRef = useRef(null);
  const activeCount = catalogFilterCount(filters);

  return (
    <div className={styles.toolbar} role="group" aria-label="Catalog controls">
      <div className={styles.controls}>
        <button ref={triggerRef} type="button" className={styles.filter} aria-haspopup="dialog" onClick={() => setDrawerOpen(true)}>
          <SlidersHorizontal size={17} aria-hidden="true" />
          Filters {activeCount > 0 && <span className={styles.count}>({activeCount})</span>}
        </button>
        <div className={styles.views} role="group" aria-label="Catalog view">
          <button type="button" aria-label="Grid view" aria-pressed={view === 'grid'} onClick={() => onChangeView('grid')}>
            <Grid2X2 size={17} aria-hidden="true" />
          </button>
          <button type="button" aria-label="List view" aria-pressed={view === 'list'} onClick={() => onChangeView('list')}>
            <List size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
      <label className={styles.sort}>
        <ArrowDownUp className={styles.sortIcon} size={16} aria-hidden="true" />
        <span className="sr-only">Sort products</span>
        <select value={sort} onChange={(event) => onChangeSort(event.target.value)}>
          <option value="">Featured Curations</option>
          <option value="price_asc">Price: Low to High</option>
          <option value="price_desc">Price: High to Low</option>
          <option value="top_rated">Highest Rated</option>
          <option value="newest">Newest Arrivals</option>
        </select>
        <ChevronDown className={styles.chevron} size={16} aria-hidden="true" />
      </label>
      {drawerOpen && (
        <CatalogFilterDrawer
          filters={filters}
          countResults={countResults}
          onApply={onApplyFilters}
          onClose={() => {
            setDrawerOpen(false);
            triggerRef.current?.focus({ preventScroll: true });
          }}
        />
      )}
    </div>
  );
}
