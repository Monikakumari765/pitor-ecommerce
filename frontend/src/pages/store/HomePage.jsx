import { useEffect, useState } from 'react';
import { Truck, ShieldCheck, RotateCcw } from 'lucide-react';
import { fetchProducts } from '../../services/api';

const CATEGORIES = [
  'All Categories',
  'Electronics',
  'Fashion',
  'Home & Living',
  'Beauty & Personal Care',
  'Sports & Outdoors',
];

const categoryImages = {
  Electronics: '🎧',
  Fashion: '🎒',
  'Home & Living': '💡',
  'Beauty & Personal Care': '🧴',
  'Sports & Outdoors': '👟',
};

export default function HomePage({
  searchQuery = '',
  submittedSearchQuery = null,
  addToCart,
  products = [],
  isLoading = false,
}) {
  const [selectedCategory, setSelectedCategory] = useState('All Categories');
  const [selectedSort, setSelectedSort] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState(searchQuery);
  const [filteredProducts, setFilteredProducts] = useState([]);
  const [loadedFiltersKey, setLoadedFiltersKey] = useState('');
  const [loadedProductsSource, setLoadedProductsSource] = useState(null);
  const [filterError, setFilterError] = useState(null);
  const searchFilter =
    (searchQuery === submittedSearchQuery ? searchQuery : debouncedSearchQuery).trim();
  const activeCategory = searchFilter ? 'All Categories' : selectedCategory;
  const categoryFilter = activeCategory === 'All Categories' ? '' : activeCategory;
  const filtersKey = JSON.stringify([searchFilter, categoryFilter, selectedSort]);
  const isFiltering = loadedFiltersKey !== filtersKey || loadedProductsSource !== products;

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
    { icon: Truck, title: 'Free Shipping', text: 'On orders over $50' },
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
              <h2 className="text-2xl font-bold text-gray-900">Best Sellers</h2>
              <label className="text-sm font-medium text-gray-600">
                Sort by
                <select
                  value={selectedSort}
                  onChange={(event) => setSelectedSort(event.target.value)}
                  className="ml-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700"
                >
                  <option value="">Featured</option>
                  <option value="price_asc">Price: Low to High</option>
                  <option value="price_desc">Price: High to Low</option>
                  <option value="stock_asc">Stock: Low to High</option>
                </select>
              </label>
            </div>
            {isLoading || isFiltering ? (
              <div className="border border-gray-200 rounded-xl p-10 text-center text-gray-500">
                Loading products…
              </div>
            ) : filterError?.key === filtersKey ? (
              <div role="alert" className="border border-red-200 rounded-xl bg-red-50 p-10 text-center text-red-700">
                {filterError.message}
              </div>
            ) : filteredProducts.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
                {filteredProducts.map((product) => {
                  const stock = product.available_stock ?? 0;
                  const image =
                    product.image_url || categoryImages[product.category] || '🛍️';

                  return (
                    <article
                      key={product.id}
                      className="bg-white border border-gray-200 rounded-xl p-5"
                    >
                      <div className="h-36 bg-gray-50 rounded-lg flex items-center justify-center text-6xl">
                        {image}
                      </div>
                      <p className="text-xs text-gray-500 mt-4">{product.category}</p>
                      <h3 className="font-semibold text-gray-900 mt-1">{product.name}</h3>
                      <div className="flex items-center justify-between mt-3">
                        <div>
                          <p className="font-bold text-gray-900">
                            ${Number(product.price).toFixed(2)}
                          </p>
                          <p className={`text-xs ${stock > 0 ? 'text-green-600' : 'text-red-600'}`}>
                            {stock > 0 ? `${stock} in stock` : 'Out of stock'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => addToCart({ ...product, image })}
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
                No products match your filters.
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
