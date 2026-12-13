import { storefrontCategories } from '../data/storefrontCategories.js';

export const catalogPriceRanges = [
  { value: 'under-500', label: 'Under ₹500', min: 0, max: 500 },
  { value: '500-to-1500', label: '₹500 to under ₹1,500', min: 500, max: 1500 },
  { value: '1500-and-up', label: '₹1,500 & above', min: 1500, max: Infinity },
];

export const emptyCatalogFilters = { categories: [], price: '', inStock: false, highlyRated: false };

export function readCatalogFilters(params) {
  const selectedCategories = params.getAll('category');
  return {
    categories: storefrontCategories.filter(({ slug }) => selectedCategories.includes(slug)).map(({ slug }) => slug),
    price: catalogPriceRanges.find(({ value }) => value === params.get('price'))?.value ?? '',
    inStock: params.get('in_stock') === '1',
    highlyRated: params.get('rating') === '4',
  };
}

export function writeCatalogFilters(params, filters) {
  const next = new URLSearchParams(params);
  for (const key of ['category', 'price', 'in_stock', 'rating']) next.delete(key);
  for (const category of filters.categories) next.append('category', category);
  if (filters.price) next.set('price', filters.price);
  if (filters.inStock) next.set('in_stock', '1');
  if (filters.highlyRated) next.set('rating', '4');
  return next;
}

export function catalogFilterCount(filters) {
  return filters.categories.length + Number(Boolean(filters.price)) + Number(filters.inStock) + Number(filters.highlyRated);
}

export function filterCatalogProducts(products, filters, getCategory) {
  const categories = new Set(storefrontCategories.filter(({ slug }) => filters.categories.includes(slug)).map(({ label }) => label));
  const price = catalogPriceRanges.find(({ value }) => value === filters.price);
  return products.filter((product) =>
    (!categories.size || categories.has(getCategory(product))) &&
    (!price || (product.price >= price.min && product.price < price.max)) &&
    (!filters.inStock || (product.available_stock ?? product.stock ?? 0) > 0) &&
    (!filters.highlyRated || (product.avg_rating ?? product.rating ?? 0) >= 4)
  );
}
