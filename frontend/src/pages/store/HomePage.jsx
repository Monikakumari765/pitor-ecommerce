import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowDownRight, Heart, ShoppingBag, Grid2X2, Headphones, Shirt, Lamp, Sparkles, Dumbbell, BookOpen } from 'lucide-react';
import ImageLightboxModal from '../../components/ImageLightboxModal';
import QuantityStepper from '../../components/QuantityStepper';
import ProductImage from '../../components/ProductImage';
import ProductImageButton from '../../components/ProductImageButton';
import { fetchProducts, fetchWishlist, toggleWishlist } from '../../services/api';
import { formatRupees } from '../../utils/currency';
import ProductDetailsModal from './ProductDetailsModal';

const CATEGORIES = [
  ['All Categories', 'All products', Grid2X2],
  ['Electronics', 'Electronics', Headphones],
  ['Fashion', 'Fashion', Shirt],
  ['Home & Living', 'Home & Living', Lamp],
  ['Beauty & Personal Care', 'Beauty & Care', Sparkles],
  ['Sports & Outdoors', 'Sports & Outdoors', Dumbbell],
  ['Books & Workspace', 'Books & Workspace', BookOpen],
];

export default function HomePage({
  authUser,
  searchQuery = '',
  submittedSearchQuery = null,
  addToCart,
  updateQuantity,
  products = [],
  isLoading = false,
  refreshProducts,
  clearSearch,
  cart = [],
}) {
  const navigate = useNavigate();
  const [recentIds, setRecentIds] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem('pitor_recent_products') || '[]');
      return Array.isArray(stored) ? stored.slice(0, 8) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try { localStorage.setItem('pitor_recent_products', JSON.stringify(recentIds)); } catch { /* Keep in-memory history. */ }
  }, [recentIds]);

  function viewProduct(product, show = setDetailsProduct) {
    setRecentIds((ids) => [product.id, ...ids.filter((id) => id !== product.id)].slice(0, 8));
    show(product);
  }

  const recentProducts = recentIds.map((id) => products.find((product) => product.id === id)).filter(Boolean);
  const [selectedCategory, setSelectedCategory] = useState('All Categories');
  const [filterAttempt, setFilterAttempt] = useState(0);
  const [selectedSort, setSelectedSort] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState(searchQuery);
  const [filteredProducts, setFilteredProducts] = useState([]);
  const [loadedFiltersKey, setLoadedFiltersKey] = useState('');
  const [loadedProductsSource, setLoadedProductsSource] = useState(null);
  const [filterError, setFilterError] = useState(null);
  const [lightboxProduct, setLightboxProduct] = useState(null);
  const [detailsProduct, setDetailsProduct] = useState(null);
  const [wishlistIds, setWishlistIds] = useState(null);
  const [showWishlist, setShowWishlist] = useState(false);
  const [pendingWishlistProduct, setPendingWishlistProduct] = useState(null);
  const [wishlistError, setWishlistError] = useState('');
  const [wishlistAttempt, setWishlistAttempt] = useState(0);
  const searchFilter =
    (searchQuery === submittedSearchQuery ? searchQuery : debouncedSearchQuery).trim();
  const activeCategory = searchFilter ? 'All Categories' : selectedCategory;
  const categoryFilter = activeCategory === 'All Categories' ? '' : activeCategory;
  const filtersKey = JSON.stringify([searchFilter, categoryFilter, selectedSort, filterAttempt]);
  const isFiltering = loadedFiltersKey !== filtersKey || loadedProductsSource !== products;
  const visibleProducts = showWishlist
    ? filteredProducts.filter((product) => wishlistIds?.has(product.id))
    : filteredProducts;

  useEffect(() => {
    if (!authUser) return;
    const controller = new AbortController();
    fetchWishlist(controller.signal)
      .then((savedProducts) => {
        if (!controller.signal.aborted) {
          setWishlistIds(new Set(savedProducts.map((product) => product.id)));
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setWishlistError(error.response?.data?.error || 'Could not load your wishlist.');
        }
      });
    return () => controller.abort();
  }, [authUser, wishlistAttempt]);

  const changeWishlist = async (productId) => {
    if (!authUser) {
      navigate('/login');
      return;
    }
    if (!wishlistIds || pendingWishlistProduct !== null) return;
    setPendingWishlistProduct(productId);
    setWishlistError('');
    try {
      const { wishlisted } = await toggleWishlist(productId);
      setWishlistIds((current) => {
        const next = new Set(current);
        if (wishlisted) next.add(productId);
        else next.delete(productId);
        return next;
      });
    } catch (error) {
      setWishlistIds(null);
      setWishlistError(error.response?.data?.error || 'Could not update your wishlist. Try again.');
      setWishlistAttempt((attempt) => attempt + 1);
    } finally {
      setPendingWishlistProduct(null);
    }
  };

  useEffect(() => {
    const timeoutID = window.setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 300);
    return () => window.clearTimeout(timeoutID);
  }, [searchQuery]);

  useEffect(() => {
    let isCurrent = true;
    fetchProducts({
      search: searchFilter,
      category: categoryFilter,
      sort: selectedSort,
    })
      .then((result) => {
        if (isCurrent) {
          setFilteredProducts(result);
          setLoadedFiltersKey(filtersKey);
          setLoadedProductsSource(products);
          setFilterError(null);
        }
      })
      .catch(() => {
        if (isCurrent) {
          setLoadedFiltersKey(filtersKey);
          setLoadedProductsSource(products);
          setFilterError({
            key: filtersKey,
            message: 'Could not load products. Please try again.',
          });
        }
      });
    return () => {
      isCurrent = false;
    };
  }, [categoryFilter, filtersKey, products, searchFilter, selectedSort]);

  function browseCategory(category) {
    clearSearch();
    setDebouncedSearchQuery('');
    setSelectedCategory(category);
    setShowWishlist(false);
  }

  return (
    <main className="storefront mx-auto max-w-7xl px-4 pb-16 pt-5 sm:px-6 lg:px-8">
      {!searchFilter && (
        <section className="store-hero" aria-labelledby="hero-title">
          <div className="store-hero-copy">
            <h1 id="hero-title" className="font-serif">Everyday finds.<br /><em>Better living.</em></h1>
            <p>Discover essentials for your home, wardrobe, and everything in between.</p>
            <a href="#catalog">
              Explore the shop <ArrowDownRight className="h-5 w-5" aria-hidden="true" />
            </a>
          </div>
          <div className="store-hero-art" aria-hidden="true">
            <img
              src="https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=1000&q=85"
              alt=""
            />
          </div>
        </section>
      )}

      <nav className="store-categories" aria-label="Product categories">
        {CATEGORIES.map(([category, label, Icon]) => (
          <button
            key={category}
            type="button"
            aria-pressed={!showWishlist && !searchFilter && activeCategory === category}
            onClick={() => browseCategory(category)}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            {label}
          </button>
        ))}
      </nav>

      <section id="catalog" aria-labelledby="catalog-title" className="scroll-mt-36">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="catalog-title" className="font-serif store-heading">
            {showWishlist ? 'Your wishlist' : searchFilter ? `Results for “${searchFilter}”` : categoryFilter || 'Shop all products'}
          </h2>
          {!isLoading && !isFiltering && filterError?.key !== filtersKey && (!showWishlist || wishlistIds) && (
            <span className="text-sm text-gray-600">{visibleProducts.length} {visibleProducts.length === 1 ? 'product' : 'products'}</span>
          )}
          {authUser && (
            <button
              type="button"
              aria-pressed={showWishlist}
              onClick={() => setShowWishlist((show) => !show)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-warm px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 aria-pressed:border-rose-200 aria-pressed:bg-rose-50 aria-pressed:text-rose-700"
            >
              <Heart className="h-4 w-4" aria-hidden="true" />
              Wishlist{wishlistIds ? ` (${wishlistIds.size})` : ''}
            </button>
          )}
        </div>
        <label className="text-sm font-medium text-gray-600">
          Sort by
          <select
            value={selectedSort}
            onChange={(event) => setSelectedSort(event.target.value)}
            className="ml-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700"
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
          {wishlistIds === null && (
            <button
              type="button"
              className="ml-2 font-semibold underline"
              onClick={() => {
                setWishlistError('');
                setWishlistAttempt((attempt) => attempt + 1);
              }}
            >
              Reload wishlist
            </button>
          )}
        </p>
      )}
      {showWishlist && wishlistIds === null ? (
        !wishlistError && <p className="rounded-xl border border-warm p-10 text-center text-gray-500">Loading wishlist…</p>
      ) : isLoading || isFiltering ? (
        <div className="border border-warm rounded-xl p-10 text-center text-gray-500">
          Loading products…
        </div>
      ) : filterError?.key === filtersKey ? (
        <div role="alert" className="border border-red-200 rounded-xl bg-red-50 p-10 text-center text-red-700">
          {filterError.message}
          <button type="button" className="ml-2 font-semibold underline" onClick={() => setFilterAttempt((attempt) => attempt + 1)}>
            Retry
          </button>
        </div>
      ) : visibleProducts.length > 0 ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 sm:gap-5">
          {visibleProducts.map((product) => {
            const quantity = cart.find((item) => item.id === product.id)?.quantity ?? 0;
            const stock = product.available_stock ?? 0;
            const wishlisted = wishlistIds?.has(product.id) ?? false;

            return (
              <article
                key={product.id}
                className="store-card transition-all duration-300 hover:shadow-lg motion-reduce:transition-none"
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
                  disabled={Boolean(authUser) && (!wishlistIds || pendingWishlistProduct !== null)}
                  onClick={() => void changeWishlist(product.id)}
                  className="absolute right-2 top-2 sm:right-3 sm:top-3 rounded-full border border-warm bg-white p-2 text-gray-600 shadow-sm hover:text-rose-600 disabled:opacity-60 aria-pressed:border-rose-200 aria-pressed:text-rose-600"
                >
                  <Heart aria-hidden="true" className={`h-5 w-5 ${wishlisted ? 'fill-current' : ''}`} />
                </button>
                <div className="store-card-body">
                  <p className="text-xs text-gray-600">{product.category}</p>
                  <h3 className="mt-1 font-semibold text-ink">
                    <button
                      type="button"
                      onClick={() => viewProduct(product)}
                      className="text-left hover:text-forest-hover hover:underline"
                    >
                      {product.name}
                    </button>
                  </h3>
                  <button
                    type="button"
                    onClick={() => viewProduct(product)}
                    className="mt-1 self-start text-left text-sm font-medium text-gray-600 hover:text-forest-hover hover:underline"
                    aria-label={product.review_count > 0
                      ? `Read reviews for ${product.name}, rated ${Number(product.avg_rating).toFixed(1)} out of 5 from ${product.review_count} reviews`
                      : `Open reviews for ${product.name}`}
                  >
                    <span aria-hidden="true" className="text-gold">★</span>{' '}
                    {product.review_count > 0
                      ? `${Number(product.avg_rating).toFixed(1)} (${product.review_count})`
                      : 'No reviews yet'}
                  </button>
                  {product.sample_review_count > 0 && (
                    <p className="text-xs text-gray-500">Includes sample reviews</p>
                  )}
                  <div className="mt-auto pt-4">
                    <div>
                      <p className="font-bold text-ink sm:text-lg">
                        {formatRupees(product.price)}
                      </p>
                      <p className={`text-xs ${stock > 0 ? 'text-green-600' : 'text-red-600'}`}>
                        {stock > 0 ? `${stock} in stock` : 'Out of stock'}
                      </p>
                    </div>
                    <div className="mt-2 grid min-h-10 animate-[quick-commerce-fade_.18s_ease-out] motion-reduce:animate-none" key={quantity > 0 ? 'stepper' : 'add'}>
                      {quantity > 0 ? (
                        <QuantityStepper name={product.name} quantity={quantity} stock={stock} onChange={(next) => updateQuantity(product.id, next)} />
                      ) : (
                        <button type="button" onClick={() => addToCart(product)} disabled={stock <= 0} className="store-add !mt-0">
                          <ShoppingBag className="h-4 w-4 shrink-0" aria-hidden="true" />
                          {stock <= 0 ? 'Sold out' : 'Add to cart'}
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
        <div className="border border-warm rounded-xl p-10 text-center text-gray-500">
          {showWishlist
            ? wishlistIds.size === 0 ? 'Your wishlist is empty.' : 'No wishlist items match your filters.'
            : 'No products match your filters.'}
          {(searchFilter || categoryFilter || showWishlist) && (
            <button type="button" className="mx-auto mt-3 block font-semibold text-blue-700 underline" onClick={() => browseCategory('All Categories')}>
              Browse all products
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
                <button type="button" onClick={() => viewProduct(product)} className="block h-full w-full rounded-xl border border-warm bg-white p-2 text-left hover:border-forest">
                  <ProductImage src={product.image_url} className="aspect-[4/3] rounded-lg" />
                  <span className="mt-2 block break-words text-sm font-semibold">{product.name}</span>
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
          products={products.length > 0 ? products : filteredProducts}
          authUser={authUser}
          onClose={() => setDetailsProduct(null)}
          onSelectProduct={viewProduct}
          cart={cart}
          onAddToCart={addToCart}
          onReviewSaved={refreshProducts}
        />
      )}
    </main>
  );
}
