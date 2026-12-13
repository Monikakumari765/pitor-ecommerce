import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { ArrowDownRight, Heart, ShoppingBag, Grid2X2, Shirt, Lamp, Sparkles, Briefcase } from 'lucide-react';
import MatchQuizModal from '../../components/MatchQuizModal';
import ImageLightboxModal from '../../components/ImageLightboxModal';
import QuantityStepper from '../../components/QuantityStepper';
import ProductImage from '../../components/ProductImage';
import ProductImageButton from '../../components/ProductImageButton';
import ProductGridSkeleton from '../../components/ProductGridSkeleton';
import StoreSearch from '../../components/StoreSearch';
import { useWishlist } from '../../hooks/useWishlist';
import { storefrontCategories } from '../../data/storefrontCategories';
import { formatRupees } from '../../utils/currency';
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
      if (location.state?.resetCatalogSearch) document.getElementById('catalog-title')?.focus({ preventScroll: true });
    }
    if (location.hash !== '#store-search') return undefined;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById('store-search')?.scrollIntoView({ block: 'start' });
      searchInputRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [location]);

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
      const stored = JSON.parse(localStorage.getItem('pitor_recent_products') || '[]');
      return Array.isArray(stored) ? stored.slice(0, 8) : [];
    } catch {
      return [];
    }
  });
  const [recentSearches, setRecentSearches] = useState(readRecentSearches);

  useEffect(() => {
    try { localStorage.setItem('pitor_recent_products', JSON.stringify(recentIds)); } catch { /* Keep in-memory history. */ }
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

  function viewProduct(product, show = (item) => setDetailsSku(item.sku), term = searchFilter) {
    rememberSearch(term && productMatchesSearch(product, term, storefrontCategory(product)) ? term : product.name);
    setRecentIds((ids) => [product.sku, ...ids.filter((id) => id !== product.sku && id !== product.id)].slice(0, 8));
    show(product);
  }

  const recentProducts = [...new Set(recentIds.map((id) => products.find((product) => product.sku === id || product.id === id)).filter(Boolean))];
  const category = storefrontCategories.find(({ slug }) => slug === params.get('category'));
  const selectedCategory = category?.label ?? '';
  const [selectedSort, setSelectedSort] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFilter, setSearchFilter] = useState('');
  const [lastCatalogReset, setLastCatalogReset] = useState(location.key);
  const [lightboxProduct, setLightboxProduct] = useState(null);
  const [detailsSku, setDetailsSku] = useState(null);
  const detailsProduct = products.find((product) => product.sku === detailsSku);
  const [localQuizOpen, setQuizOpen] = useState(false);
  const quizFromLink = params.get('quiz') === '1';
  const quizOpen = localQuizOpen || quizFromLink;
  const { ids: wishlistIds, synced: wishlistSynced, error: wishlistError, pending: pendingWishlistProduct, toggle: changeWishlist, reload: reloadWishlist } = useWishlist(authUser, notify);
  const scopedProducts = products.filter((product) => {
    const collection = storefrontCategory(product);
    return (!showWishlist || wishlistIds.has(product.id)) &&
      (!selectedCategory || collection === selectedCategory);
  });
  const visibleProducts = scopedProducts.filter((product) => productMatchesSearch(product, searchFilter, storefrontCategory(product)));
  const trimmedQuery = searchQuery.trim();
  const searchSuggestions = trimmedQuery
    ? scopedProducts.filter((product) => productMatchesSearch(product, trimmedQuery, storefrontCategory(product))).slice(0, 4)
    : [];
  const sortProducts = {
    price_asc: (left, right) => left.price - right.price,
    price_desc: (left, right) => right.price - left.price,
    top_rated: (left, right) => right.avg_rating - left.avg_rating || right.review_count - left.review_count,
    stock_asc: (left, right) => left.available_stock - right.available_stock,
  }[selectedSort] ?? ((left, right) => Number(Boolean(right.description)) - Number(Boolean(left.description)));
  visibleProducts.sort(sortProducts);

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
    if (browseAll && (category || showWishlist)) browseCategory('');
  }

  function browseCategory(slug) {
    const next = new URLSearchParams(params);
    if (slug) next.set('category', slug);
    else next.delete('category');
    next.delete('wishlist');
    setParams(next, { replace: true });
  }

  function resetFilters(clearWishlist = false) {
    const next = new URLSearchParams(params);
    next.delete('category');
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
        <div className="store-hero-art" aria-hidden="true">
          <img
            src="https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=1000&q=85"
            alt=""
          />
        </div>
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
              aria-pressed={!showWishlist && (category?.slug ?? '') === slug}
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
          <h2 id="catalog-title" tabIndex={-1} className="font-serif store-heading">
            {showWishlist ? 'Your wishlist' : searchFilter ? `Results for “${searchFilter}”` : selectedCategory || 'Shop all products'}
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
        <label className="text-sm font-medium text-gray-600">
          Sort by
          <select
            value={selectedSort}
            onChange={(event) => setSelectedSort(event.target.value)}
            className="ml-2 rounded-store border border-warm bg-paper px-3 py-2 text-sm text-ink"
          >
            <option value="">Featured</option>
            <option value="top_rated">Top Rated</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="stock_asc">Stock: Low to High</option>
          </select>
        </label>
      </div>
      {wishlistError && (
        <p role="alert" className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          {wishlistError}
          <button type="button" className="ml-2 font-semibold underline" onClick={reloadWishlist}>Retry sync</button>
        </p>
      )}
      {showWishlist && !wishlistSynced && !wishlistError && wishlistIds.size === 0 ? (
        <ProductGridSkeleton label="Loading wishlist…" />
      ) : isLoading ? (
        <ProductGridSkeleton />
      ) : catalogError && products.length === 0 ? null : visibleProducts.length > 0 ? (
        <div className="store-catalog-grid">
          {visibleProducts.map((product) => {
            const quantity = cart.find((item) => item.id === product.id)?.quantity ?? 0;
            const stock = product.available_stock ?? 0;
            const wishlisted = wishlistIds?.has(product.id) ?? false;

            return (
              <article
                key={product.id}
                className="store-card transition-colors duration-200 motion-reduce:transition-none"
              >
                <ProductImageButton
                  product={product}
                  onEnlarge={(item) => viewProduct(item, setLightboxProduct)}
                  className="store-card-image"
                  imageClassName="aspect-square w-full"
                  showLabel
                />
                <button
                  type="button"
                  aria-label={`Wishlist ${product.name}`}
                  aria-pressed={wishlisted}
                  aria-busy={pendingWishlistProduct === product.id}
                  disabled={product.preview || !wishlistSynced || pendingWishlistProduct !== null}
                  onClick={() => void changeWishlist(product.id)}
                  className="absolute right-2 top-2 rounded-store border border-warm bg-paper p-2 text-gray-600 hover:text-rose-600 disabled:opacity-60 aria-pressed:border-rose-200 aria-pressed:text-rose-600 sm:right-3 sm:top-3"
                >
                  <Heart aria-hidden="true" className={`h-5 w-5 ${wishlisted ? 'fill-current' : ''}`} />
                </button>
                <div className="store-card-body">
                  <p className="text-[.7rem] font-semibold tracking-[.075em] text-stone-600 uppercase">{storefrontCategory(product)}</p>
                  <h3 className="mt-1 font-serif text-base leading-snug font-semibold text-forest sm:text-lg">
                    <button
                      type="button"
                      onClick={() => viewProduct(product)}
                      className="w-full min-h-[2lh] text-left hover:text-forest-hover hover:underline"
                    >
                      <span className="store-product-title">{product.name}</span>
                    </button>
                  </h3>
                  <button
                    type="button"
                    onClick={() => viewProduct(product)}
                    className="mt-1 self-start text-left text-sm font-medium text-gray-600 hover:text-forest-hover hover:underline"
                    aria-label={product.preview ? `View details for ${product.name}` : product.review_count > 0
                      ? `Read reviews for ${product.name}, rated ${Number(product.avg_rating).toFixed(1)} out of 5 from ${product.review_count} reviews`
                      : `Open reviews for ${product.name}`}
                  >
                    <span aria-hidden="true" className="text-gold">★</span>{' '}
                    {product.preview ? 'View product details' : product.review_count > 0
                      ? `${Number(product.avg_rating).toFixed(1)} (${product.review_count})`
                      : 'No reviews yet'}
                  </button>
                  {product.sample_review_count > 0 && (
                    <p className="text-xs text-gray-500">Includes sample reviews</p>
                  )}
                  <div className="mt-auto pt-4">
                    <div className="border-t border-warm pt-3">
                      <p className="font-semibold text-ink tabular-nums sm:text-lg">
                        {formatRupees(product.price)}
                      </p>
                      <p className={`text-xs ${stock > 0 ? 'text-forest' : 'text-red-700'}`}>
                        {product.preview ? 'Checking availability' : stock > 0 ? `${stock} in stock` : 'Out of stock'}
                      </p>
                    </div>
                    <div className="mt-2 grid min-h-11 animate-[quick-commerce-fade_.18s_ease-out] motion-reduce:animate-none" key={quantity > 0 ? 'stepper' : 'add'}>
                      {quantity > 0 ? (
                        <QuantityStepper name={product.name} quantity={quantity} stock={stock} onChange={(next) => updateQuantity(product.id, next)} />
                      ) : (
                        <button type="button" onClick={() => addToCart(product)} disabled={product.preview || stock <= 0} className="store-add !mt-0">
                          <ShoppingBag className="h-4 w-4 shrink-0" aria-hidden="true" />
                          {product.preview ? 'Awaiting stock check' : stock <= 0 ? 'Sold out' : 'Add to cart'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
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
          ) : !showWishlist && selectedCategory && searchFilter ? (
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
        <section className="mt-10" aria-labelledby="recent-title">
          <h2 id="recent-title" className="font-serif text-2xl font-bold">Recently Viewed</h2>
          <p className="mt-1 text-sm text-stone-600">Pick up where you left off</p>
          <ul className="mt-4 flex snap-x gap-3 overflow-x-auto px-1 py-1">
            {recentProducts.map((product) => (
              <li key={product.id} className="w-40 shrink-0 snap-start sm:w-48">
                <button type="button" onClick={() => viewProduct(product)} className="block h-full w-full rounded-store border border-warm bg-paper p-2 text-left hover:border-forest">
                  <ProductImage src={product.image_url} className="aspect-[4/3] rounded-store" />
                  <span className="mt-2 block break-words font-serif text-sm font-semibold">{product.name}</span>
                  <span className="mt-1 block text-xs text-stone-600">{formatRupees(product.price)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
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
          onClose={() => setDetailsSku(null)}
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
