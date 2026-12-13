import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom';
import { ArrowDownRight, Heart, Grid2X2, Shirt, Lamp, Sparkles, Briefcase } from 'lucide-react';
import CatalogToolbar from '../../components/CatalogToolbar';
import HeroShowcase from '../../components/HeroShowcase';
import MatchQuizModal from '../../components/MatchQuizModal';
import ImageLightboxModal from '../../components/ImageLightboxModal';
import ProductCard from '../../components/ProductCard';
import ProductGridSkeleton from '../../components/ProductGridSkeleton';
import RecentlyViewed from '../../components/RecentlyViewed';
import StoreSearch from '../../components/StoreSearch';
import { useWishlist } from '../../hooks/useWishlist';
import { storefrontCategories } from '../../data/storefrontCategories';
import { compareHighestRated } from '../../data/catalogSampleReviews';
import { catalogFilterCount, emptyCatalogFilters, filterCatalogProducts, readCatalogFilters, writeCatalogFilters } from '../../utils/catalogFilters';
import { productMatchesSearch } from '../../utils/productSearch';
import ProductDetailsModal from './ProductDetailsModal';

const categoryIcons = {
  'apparel-wardrobe': Shirt,
  'everyday-carry-accessories': Briefcase,
  'home-living': Lamp,
  'wellness-personal-care': Sparkles,
};
const categories = [{ slug: '', label: 'All' }, ...storefrontCategories];
const recentSearchesKey = 'pitor_recent_searches';
const recentSearchLimit = 6;
const recentProductsKey = 'pitor_recent_products';
const recentProductLimit = 5;
const catalogViewKey = 'pitor_catalog_view';

const catalogSorts = {
  price_asc: (left, right) => left.price - right.price,
  price_desc: (left, right) => right.price - left.price,
  top_rated: compareHighestRated,
  newest: (left, right) =>
    (Date.parse(right.created_at) || 0) - (Date.parse(left.created_at) || 0) ||
    (Number(right.seed_order ?? right.id) || 0) - (Number(left.seed_order ?? left.id) || 0),
};

function sortFeatured(left, right) {
  return Number(Boolean(right.tags?.length)) - Number(Boolean(left.tags?.length)) ||
    Number(Boolean(right.description)) - Number(Boolean(left.description));
}

const legacyCategories = {
  Fashion: 'Apparel & Wardrobe',
  Electronics: 'Everyday Carry & Accessories',
  'Books & Workspace': 'Everyday Carry & Accessories',
  'Beauty & Personal Care': 'Wellness & Personal Care',
  'Sports & Outdoors': 'Wellness & Personal Care',
};

function storefrontCategory(product) {
  if (product.sku === 'FASH-201' || product.sku === 'FASH-202') return 'Everyday Carry & Accessories';
  if (product.sku === 'PIT-SPO-001') return 'Apparel & Wardrobe';
  return legacyCategories[product.category] ?? product.category;
}

function readRecentSearches() {
  try {
    const stored = JSON.parse(localStorage.getItem(recentSearchesKey) ?? '[]');
    if (!Array.isArray(stored)) return [];
    const terms = new Map();
    for (const entry of stored) {
      const term = typeof entry === 'string' ? entry.trim() : '';
      if (!term || terms.has(term.toLowerCase())) continue;
      terms.set(term.toLowerCase(), term);
      if (terms.size === recentSearchLimit) break;
    }
    return [...terms.values()];
  } catch {
    return [];
  }
}

export default function HomePage({
  authUser,
  addToCart,
  updateQuantity,
  products = [],
  isLoading = false,
  catalogError,
  refreshProducts,
  onRequestProduct,
  notify,
  toast,
  delivery,
  onSelectDeliveryZone,
  cart = [],
}) {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const searchInputRef = useRef(null);
  const showWishlist = params.get('wishlist') === '1';
  function setShowWishlist(show) {
    if (show === showWishlist) return;
    const next = new URLSearchParams(params);
    if (show) next.set('wishlist', '1');
    else next.delete('wishlist');
    setParams(next, { replace: true });
  }

  useEffect(() => {
    if (location.hash === '#catalog') {
      document.getElementById('catalog')?.scrollIntoView();
      if (navigationType !== 'POP' && location.state?.resetCatalogSearch) {
        document.getElementById('catalog-title')?.focus({ preventScroll: true });
      }
    }
    if (location.hash !== '#store-search') return undefined;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById('store-search')?.scrollIntoView({ block: 'start' });
      searchInputRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [location, navigationType]);

  useEffect(() => {
    function focusSearch(event) {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented ||
        event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest('input, textarea, select')) ||
        document.querySelector('dialog[open]')) return;
      event.preventDefault();
      searchInputRef.current?.focus();
    }
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, []);
  const [recentIds, setRecentIds] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(recentProductsKey) ?? '[]');
      if (!Array.isArray(stored)) return [];
      return [...new Set(stored.filter((id) => (typeof id === 'string' && id.trim()) || Number.isInteger(id)))]
        .slice(0, recentProductLimit);
    } catch {
      return [];
    }
  });
  const [recentSearches, setRecentSearches] = useState(readRecentSearches);

  useEffect(() => {
    try {
      if (recentIds.length > 0) localStorage.setItem(recentProductsKey, JSON.stringify(recentIds));
      else localStorage.removeItem(recentProductsKey);
    } catch { /* Keep in-memory history. */ }
  }, [recentIds]);

  useEffect(() => {
    try {
      localStorage.setItem(recentSearchesKey, JSON.stringify(recentSearches));
    } catch { /* Keep in-memory history. */ }
  }, [recentSearches]);

  function rememberSearch(term) {
    if (!term) return;
    setRecentSearches((terms) => [
      term,
      ...terms.filter((previous) => previous.toLowerCase() !== term.toLowerCase()),
    ].slice(0, recentSearchLimit));
  }

  function rememberProduct(product, term = searchFilter) {
    rememberSearch(term && productMatchesSearch(product, term, storefrontCategory(product)) ? term : product.name);
    setRecentIds((ids) => [product.sku, ...ids.filter((id) => id !== product.sku && id !== product.id)].slice(0, recentProductLimit));
  }

  function productLink(product) {
    const next = new URLSearchParams(params);
    next.set('product', product.sku);
    return {
      to: { pathname: location.pathname, search: `?${next}` },
      state: detailsSku ? location.state : { openedProductInStore: true },
    };
  }

  function showProductDetails(product) {
    const { to, state } = productLink(product);
    navigate(to, { replace: Boolean(detailsSku), state });
  }

  function closeProductDetails() {
    if (location.state?.openedProductInStore) {
      navigate(-1);
      return;
    }
    const next = new URLSearchParams(params);
    next.delete('product');
    setParams(next, { replace: true });
  }

  function viewProduct(product, show = showProductDetails, term = searchFilter) {
    rememberProduct(product, term);
    show(product);
  }

  function clearRecentlyViewed() {
    setRecentIds([]);
    document.getElementById('catalog-title')?.focus({ preventScroll: true });
    notify('Browsing history cleared.');
  }

  const recentProducts = [...new Set(recentIds.map((id) => products.find((product) => product.sku === id || product.id === id)).filter(Boolean))];

  function removeRecentlyViewed(product) {
    setRecentIds((ids) => ids.filter((id) => id !== product.sku && id !== product.id));
    if (recentProducts.length === 1) document.getElementById('catalog-title')?.focus({ preventScroll: true });
  }

  const catalogFilters = readCatalogFilters(params);
  const selectedCategory = catalogFilters.categories.length === 1
    ? storefrontCategories.find(({ slug }) => slug === catalogFilters.categories[0])?.label ?? ''
    : '';
  const [selectedSort, setSelectedSort] = useState('');
  const [catalogView, setCatalogView] = useState(() => {
    try { return localStorage.getItem(catalogViewKey) === 'list' ? 'list' : 'grid'; }
    catch { return 'grid'; }
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFilter, setSearchFilter] = useState('');
  const [lastCatalogReset, setLastCatalogReset] = useState(location.key);
  const [lightboxProduct, setLightboxProduct] = useState(null);
  const detailsSku = params.get('product');
  const detailsProduct = products.find((product) => product.sku === detailsSku);
  const [localQuizOpen, setQuizOpen] = useState(false);
  const quizFromLink = params.get('quiz') === '1';
  const quizOpen = localQuizOpen || quizFromLink;
  const { ids: wishlistIds, synced: wishlistSynced, error: wishlistError, pending: pendingWishlistProduct, toggle: changeWishlist, reload: reloadWishlist } = useWishlist(authUser, notify);
  const availableProducts = showWishlist ? products.filter((product) => wishlistIds.has(product.id)) : products;
  const matchesSearch = (product, query) => productMatchesSearch(product, query, storefrontCategory(product));
  const matchingProducts = availableProducts.filter((product) => matchesSearch(product, searchFilter));
  const visibleProducts = filterCatalogProducts(matchingProducts, catalogFilters, storefrontCategory)
    .sort(catalogSorts[selectedSort] ?? sortFeatured);
  const trimmedQuery = searchQuery.trim();
  const searchSuggestions = trimmedQuery
    ? filterCatalogProducts(availableProducts, catalogFilters, storefrontCategory).filter((product) => matchesSearch(product, trimmedQuery)).slice(0, 4)
    : [];

  function changeCatalogView(view) {
    setCatalogView(view);
    try { localStorage.setItem(catalogViewKey, view); } catch { /* Keep the session preference. */ }
  }

  if (location.state?.resetCatalogSearch && lastCatalogReset !== location.key) {
    setLastCatalogReset(location.key);
    clearSearch();
    setSelectedSort('');
  }

  useEffect(() => {
    const timeoutID = window.setTimeout(() => setSearchFilter(searchQuery.trim()), 300);
    return () => window.clearTimeout(timeoutID);
  }, [searchQuery]);

  function clearSearch() {
    setSearchQuery('');
    setSearchFilter('');
  }

  function submitSearch(term, browseAll = false) {
    const query = term.trim();
    setSearchQuery(query);
    setSearchFilter(query);
    rememberSearch(query);
    if (browseAll && (catalogFilters.categories.length || showWishlist)) browseCategory('');
  }

  function browseCategory(slug) {
    const next = writeCatalogFilters(params, { ...catalogFilters, categories: slug ? [slug] : [] });
    next.delete('wishlist');
    setParams(next, { replace: true });
  }

  function applyCatalogFilters(filters) {
    const next = writeCatalogFilters(params, filters);
    if (next.toString() !== params.toString()) setParams(next, { replace: true });
  }

  function resetFilters(clearWishlist = false) {
    const next = writeCatalogFilters(params, emptyCatalogFilters);
    if (clearWishlist) next.delete('wishlist');
    setParams(next, { replace: true });
    clearSearch();
    setSelectedSort('');
  }

  function closeQuiz() {
    setQuizOpen(false);
    if (quizFromLink) {
      const next = new URLSearchParams(params);
      next.delete('quiz');
      setParams(next, { replace: true });
    }
  }

  return (
    <main className="storefront mx-auto max-w-7xl px-4 pb-16 pt-5 sm:px-6 lg:px-8">
      <section className="store-hero mb-6" aria-labelledby="hero-title">
        <div className="store-hero-copy">
          <h1 id="hero-title" className="font-serif">Everyday finds.<br /><em>Better living.</em></h1>
          <p>Discover essentials for your home, wardrobe, and everything in between.</p>
          <Link to="#store-search">
            Explore the shop <ArrowDownRight className="h-5 w-5" aria-hidden="true" />
          </Link>
        </div>
        <HeroShowcase
          products={products}
          isLoading={isLoading}
          paused={Boolean(detailsProduct)}
          getCategory={storefrontCategory}
          getProductLink={productLink}
          onExplore={rememberProduct}
        />
      </section>

      <section aria-label="Personal shopping tools" className="mb-6 flex flex-wrap items-center justify-between gap-3 border-y border-warm py-3">
        <Link to="/bundles" className="rounded-store px-3 py-2 text-sm font-semibold text-forest underline decoration-gold underline-offset-4 hover:bg-paper">
          Build Your Own Bundle <span className="ml-1 text-xs text-gold">· Save 15%</span>
        </Link>
        <button type="button" onClick={() => setQuizOpen(true)} disabled={isLoading || products.length === 0} className="rounded-store border border-warm bg-paper px-3 py-2 text-left text-sm font-semibold text-forest hover:border-forest disabled:opacity-50">
          Not sure what to pick? Take a 15-second quiz
        </button>
      </section>

      <StoreSearch
        inputRef={searchInputRef}
        query={searchQuery}
        products={products}
        suggestions={searchSuggestions}
        recentSearches={recentSearches}
        onChange={setSearchQuery}
        onClearQuery={clearSearch}
        onClearHistory={() => setRecentSearches([])}
        onSearch={submitSearch}
        onSelectProduct={(product) => viewProduct(product, undefined, trimmedQuery)}
      />
      <div className="mx-auto -mt-2 mb-5 flex w-full max-w-3xl flex-wrap items-center justify-end gap-x-2 gap-y-1 text-sm">
        {searchFilter && !showWishlist && visibleProducts.length <= 3 && (
          <span className="text-stone-700">Can’t find what you’re looking for?</span>
        )}
        <button type="button" aria-haspopup="dialog" onClick={() => onRequestProduct(searchFilter, selectedCategory)} className="font-semibold text-forest underline decoration-gold underline-offset-4 hover:text-forest-hover">
          Request a Product
        </button>
      </div>

      <nav className="store-categories" aria-label="Product categories">
        {categories.map(({ slug, label }) => {
          const Icon = categoryIcons[slug] ?? Grid2X2;
          return (
            <button
              key={slug}
              type="button"
              aria-pressed={!showWishlist && (slug ? catalogFilters.categories.includes(slug) : !catalogFilters.categories.length)}
              onClick={() => browseCategory(slug)}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </nav>

      <section id="catalog" aria-labelledby="catalog-title" className="scroll-mt-36">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="catalog-title" tabIndex={-1} className="font-serif store-heading focus:outline-none">
            {showWishlist ? 'Your wishlist' : searchFilter ? `Results for “${searchFilter}”` : selectedCategory || (catalogFilterCount(catalogFilters) ? 'Filtered products' : 'Shop all products')}
          </h2>
          {!isLoading && !catalogError && (
            <span className="text-sm text-gray-600">{visibleProducts.length} {visibleProducts.length === 1 ? 'product' : 'products'}</span>
          )}
          <button
              type="button"
              aria-pressed={showWishlist}
              onClick={() => setShowWishlist(!showWishlist)}
              className="inline-flex items-center gap-1.5 rounded-store border border-warm bg-paper px-3 py-2 text-sm font-semibold text-forest hover:border-forest aria-pressed:border-rose-200 aria-pressed:bg-rose-50 aria-pressed:text-rose-700"
            >
              <Heart className="h-4 w-4" aria-hidden="true" />
              Wishlist ({wishlistIds.size})
            </button>
        </div>
      </div>
      <CatalogToolbar
        filters={catalogFilters}
        onApplyFilters={applyCatalogFilters}
        countResults={(draft) => filterCatalogProducts(matchingProducts, draft, storefrontCategory).length}
        view={catalogView}
        onChangeView={changeCatalogView}
        sort={selectedSort}
        onChangeSort={setSelectedSort}
      />
      {wishlistError && (
        <p role="alert" className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          {wishlistError}
          <button type="button" className="ml-2 font-semibold underline" onClick={reloadWishlist}>Retry sync</button>
        </p>
      )}
      {showWishlist && !wishlistSynced && !wishlistError && wishlistIds.size === 0 ? (
        <ProductGridSkeleton label="Loading wishlist…" view={catalogView} />
      ) : isLoading ? (
        <ProductGridSkeleton view={catalogView} />
      ) : catalogError && products.length === 0 ? null : visibleProducts.length > 0 ? (
        <div className={catalogView === 'list' ? 'store-catalog-list' : 'store-catalog-grid'}>
          {visibleProducts.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              view={catalogView}
              quantity={cart.find((item) => item.id === product.id)?.quantity ?? 0}
              wishlisted={wishlistIds.has(product.id)}
              wishlistBusy={pendingWishlistProduct === product.id}
              wishlistDisabled={product.preview || !wishlistSynced || pendingWishlistProduct !== null}
              onToggleWishlist={() => void changeWishlist(product.id)}
              onEnlarge={(item) => viewProduct(item, setLightboxProduct)}
              onOpen={() => viewProduct(product)}
              onAdd={() => addToCart(product)}
              onChangeQuantity={(next) => updateQuantity(product.id, next)}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-store border border-warm bg-paper p-10 text-center text-stone-600">
          {showWishlist
            ? wishlistIds.size === 0 ? 'Your wishlist is empty.' : 'No wishlist items match your filters.'
            : 'No products found.'}
          {showWishlist && wishlistIds.size === 0 ? (
            <button type="button" className="mx-auto mt-3 block font-semibold text-blue-700 underline" onClick={() => resetFilters(true)}>
              Browse products
            </button>
          ) : !showWishlist && catalogFilters.categories.length > 0 && searchFilter ? (
            <button type="button" className="mx-auto mt-3 block font-semibold text-blue-700 underline" onClick={() => browseCategory('')}>
              Search all categories
            </button>
          ) : (
            <button type="button" className="mx-auto mt-3 block font-semibold text-blue-700 underline" onClick={() => resetFilters()}>
              Reset Filters
            </button>
          )}
        </div>
      )}
      </section>
      {!searchFilter && !showWishlist && recentProducts.length > 0 && (
        <RecentlyViewed
          products={recentProducts}
          getCategory={storefrontCategory}
          onClear={clearRecentlyViewed}
          onRemove={removeRecentlyViewed}
          onSelect={viewProduct}
        />
      )}
      {lightboxProduct && (
        <ImageLightboxModal
          imageUrl={lightboxProduct.image_url}
          productName={lightboxProduct.name}
          onClose={() => setLightboxProduct(null)}
        />
      )}
      {detailsProduct && (
        <ProductDetailsModal
          product={detailsProduct}
          products={products}
          delivery={delivery}
          onSelectDeliveryZone={onSelectDeliveryZone}
          toast={toast}
          authUser={authUser}
          onClose={closeProductDetails}
          onSelectProduct={viewProduct}
          cart={cart}
          onAddToCart={addToCart}
          onOpenQuiz={() => setQuizOpen(true)}
          onReviewSaved={refreshProducts}
        />
      )}
      {quizOpen && (
        <MatchQuizModal
          products={products}
          onClose={closeQuiz}
          onViewMatch={(product) => {
            closeQuiz();
            viewProduct(product);
          }}
        />
      )}
    </main>
  );
}
