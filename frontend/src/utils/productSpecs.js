export function productSpecs(product) {
  const candidates = [
    ...(product.specs ?? []),
    ...(product.tags ?? []),
    `Category: ${product.category}`,
    `Item code: ${product.sku}`,
  ];
  return [...new Set(candidates.filter((value) => typeof value === 'string').map((value) => value.trim()).filter(Boolean))].slice(0, 2);
}
