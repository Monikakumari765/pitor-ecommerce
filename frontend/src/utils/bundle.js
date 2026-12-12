export const bundleSize = 3;
export const bundleDiscountPercent = 15;

export function bundleDiscountPaise(subtotalPaise) {
  return Math.round((subtotalPaise * bundleDiscountPercent) / 100);
}

export function cartTotals(cart, bundles = []) {
  const prices = new Map(cart.map(({ id, price }) => [id, Math.round(price * 100)]));
  const subtotalPaise = cart.reduce((sum, item) => sum + prices.get(item.id) * item.quantity, 0);
  const bundleSavingsPaise = bundles.reduce((sum, bundle) => {
    const bundleSubtotal = bundle.reduce((amount, id) => amount + prices.get(id), 0);
    return sum + bundleDiscountPaise(bundleSubtotal);
  }, 0);

  return {
    subtotal: subtotalPaise / 100,
    bundleSavings: bundleSavingsPaise / 100,
    total: (subtotalPaise - bundleSavingsPaise) / 100,
  };
}
