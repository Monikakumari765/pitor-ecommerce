const searchAliases = new Map([
  ['PIT-SPO-001', 'nike shoes trainers'],
  ['HOME-301', 'coffee cup tea cup'],
]);

export function productMatchesSearch(product, query, collection) {
  const terms = query.toLowerCase().match(/[\p{L}\p{N}]+/gu);
  if (!terms) return true;

  const searchable = [
    product.name,
    product.sku,
    product.category,
    collection,
    ...(product.tags ?? []),
    searchAliases.get(product.sku),
  ].join(' ').toLowerCase();

  return terms.every((term) => searchable.includes(term));
}
