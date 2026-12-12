import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Heart, Truck, ShieldCheck, RotateCcw } from 'lucide-react';
import ImageLightboxModal from '../../components/ImageLightboxModal';
import ProductImageButton from '../../components/ProductImageButton';
import { fetchProducts, fetchWishlist, toggleWishlist } from '../../services/api';
import { formatRupees } from '../../utils/currency';
import ProductDetailsModal from './ProductDetailsModal';

const CATEGORIES = [
  'All Categories',
  'Electronics',
  'Fashion',
  'Home & Living',
  'Beauty & Personal Care',
  'Sports & Outdoors',
  'Books & Workspace',
];

export default function HomePage({
  authUser,
  searchQuery = '',
  submittedSearchQuery = null,
  addToCart,
  products = [],
  isLoading = false,
  refreshProducts,
}) {
  const navigate = useNavigate();
  const [selectedCategory, setSelectedCategory] = useState('All Categories');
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
  const filtersKey = JSON.stringify([searchFilter, categoryFilter, selectedSort]);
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

  const trustBadges = [
    { icon: Truck, title: 'Free Shipping', text: 'On orders over ₹50' },
    { icon: ShieldCheck, title: 'Secure Payments', text: '100% protected checkout' },
    { icon: RotateCcw, title: 'Easy Returns', text: '30-day return policy' },
  ];

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
        <aside>
          <h2 className="text-lg font-bold text-gray-900 mb-4">Browse Categories</h2>
          <div className="bg-white border border-gray-200 rounded-xl p-2">
            {CATEGORIES.map((category) => (
              <button
                key={category}
                type="button"
                onClick={() => setSelectedCategory(category)}
                className={`w-full text-left px-4 py-2.5 rounded-lg text-sm transition ${
                  activeCategory === category
                    ? 'bg-blue-50 text-blue-700 font-semibold'
                    : 'text-gray-700 hover:bg-gray-50'
                }`}
              >
                {category}
              </button>
            ))}
          </div>
        </aside>

        <section className="lg:col-span-3 space-y-6">
          <div className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-2xl px-8 py-12">
            <p className="text-sm font-bold tracking-widest">WELCOME TO PITOR</p>
            <h1 className="text-3xl sm:text-4xl font-bold mt-2">Discover. Shop. Enjoy.</h1>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {trustBadges.map(({ icon: Icon, title, text }) => (
              <div key={title} className="bg-white border border-gray-200 rounded-xl p-4 flex items-center gap-3">
                <div className="bg-blue-50 text-blue-600 p-2.5 rounded-lg">
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <p className="font-semibold text-gray-900 text-sm">{title}</p>
                  <p className="text-xs text-gray-500">{text}</p>
                </div>
              </div>
            ))}
          </div>

          <div>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-2xl font-bold text-gray-900">{showWishlist ? 'Your Wishlist' : 'Best Sellers'}</h2>
                {authUser && (
                  <button
                    type="button"
                    aria-pressed={showWishlist}
                    onClick={() => setShowWishlist((show) => !show)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 aria-pressed:border-rose-200 aria-pressed:bg-rose-50 aria-pressed:text-rose-700"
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
              !wishlistError && <p className="rounded-xl border border-gray-200 p-10 text-center text-gray-500">Loading wishlist…</p>
            ) : isLoading || isFiltering ? (
              <div className="border border-gray-200 rounded-xl p-10 text-center text-gray-500">
                Loading products…
              </div>
            ) : filterError?.key === filtersKey ? (
              <div role="alert" className="border border-red-200 rounded-xl bg-red-50 p-10 text-center text-red-700">
                {filterError.message}
              </div>
            ) : visibleProducts.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
                {visibleProducts.map((product) => {
                  const stock = product.available_stock ?? 0;
                  const wishlisted = wishlistIds?.has(product.id) ?? false;

                  return (
                    <article
                      key={product.id}
                      className="relative bg-white border border-gray-200 rounded-xl p-5"
                    >
                      <ProductImageButton
                        product={product}
                        onEnlarge={setLightboxProduct}
                        className="w-full rounded-lg"
                        imageClassName="aspect-[4/3] w-full"
                        showLabel
                      />
                      <button
                        type="button"
                        aria-label={`Wishlist ${product.name}`}
                        aria-pressed={wishlisted}
                        aria-busy={pendingWishlistProduct === product.id}
                        disabled={Boolean(authUser) && (!wishlistIds || pendingWishlistProduct !== null)}
                        onClick={() => void changeWishlist(product.id)}
                        className="absolute right-7 top-7 rounded-full border border-gray-200 bg-white p-2 text-gray-600 shadow-sm hover:text-rose-600 disabled:opacity-60 aria-pressed:border-rose-200 aria-pressed:text-rose-600"
                      >
                        <Heart aria-hidden="true" className={`h-5 w-5 ${wishlisted ? 'fill-current' : ''}`} />
                      </button>
                      <p className="text-xs text-gray-500 mt-4">{product.category}</p>
                      <h3 className="mt-1 font-semibold text-gray-900">
                        <button
                          type="button"
                          onClick={() => setDetailsProduct(product)}
                          className="text-left hover:text-blue-700 hover:underline"
                        >
                          {product.name}
                        </button>
                      </h3>
                      <button
                        type="button"
                        onClick={() => setDetailsProduct(product)}
                        className="mt-1 text-sm font-medium text-gray-600 hover:text-blue-700 hover:underline"
                        aria-label={product.review_count > 0
                          ? `Read reviews for ${product.name}, rated ${Number(product.avg_rating).toFixed(1)} out of 5 from ${product.review_count} reviews`
                          : `Open reviews for ${product.name}`}
                      >
                        <span aria-hidden="true" className="text-amber-500">★</span>{' '}
                        {product.review_count > 0
                          ? `${Number(product.avg_rating).toFixed(1)} (${product.review_count})`
                          : 'No reviews yet'}
                      </button>
                      {product.sample_review_count > 0 && (
                        <p className="text-xs text-gray-500">Includes sample reviews</p>
                      )}
                      <div className="flex items-center justify-between mt-3">
                        <div>
                          <p className="font-bold text-gray-900">
                            {formatRupees(product.price)}
                          </p>
                          <p className={`text-xs ${stock > 0 ? 'text-green-600' : 'text-red-600'}`}>
                            {stock > 0 ? `${stock} in stock` : 'Out of stock'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => addToCart(product)}
                          disabled={stock === 0}
                          className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {stock === 0 ? 'Sold out' : 'Add'}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="border border-gray-200 rounded-xl p-10 text-center text-gray-500">
                {showWishlist
                  ? wishlistIds.size === 0 ? 'Your wishlist is empty.' : 'No wishlist items match your filters.'
                  : 'No products match your filters.'}
              </div>
            )}
          </div>
        </section>
      </div>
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
          onSelectProduct={setDetailsProduct}
          onReviewSaved={refreshProducts}
        />
      )}
    </main>
  );
}
