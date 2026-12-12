import { useMemo, useState } from 'react';
import { bundleSize } from '../utils/bundle';

const emptyCart = { items: [], bundles: [] };

function keepCompleteBundles(items, bundles) {
  const available = new Map(items.map(({ id, quantity }) => [id, quantity]));
  return bundles.filter((bundle) => {
    if (bundle.some((id) => !available.get(id))) return false;
    for (const id of bundle) available.set(id, available.get(id) - 1);
    return true;
  });
}

export function useCart(products) {
  const [state, setCart] = useState(emptyCart);
  const catalog = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const cart = useMemo(() => state.items.map((item) => ({
    ...item,
    ...catalog.get(item.id),
    quantity: item.quantity,
  })), [catalog, state.items]);

  function canAdd(id, items) {
    return (items.find((item) => item.id === id)?.quantity ?? 0) < (catalog.get(id)?.available_stock ?? 0);
  }

  function addProducts(ids, asBundle = false) {
    setCart((current) => {
      if (!ids.every((id) => canAdd(id, current.items))) return current;
      const items = current.items.map((item) => ids.includes(item.id)
        ? { ...item, quantity: item.quantity + 1 }
        : item);
      for (const id of ids) {
        if (!current.items.some((item) => item.id === id)) items.push({ ...catalog.get(id), quantity: 1 });
      }
      return { items, bundles: asBundle ? [...current.bundles, ids] : current.bundles };
    });
  }

  function addBundle(ids) {
    if (ids.length !== bundleSize || new Set(ids).size !== bundleSize || !ids.every((id) => canAdd(id, state.items))) {
      return false;
    }
    addProducts([...ids], true);
    return true;
  }

  function updateQuantity(id, quantity) {
    setCart((current) => {
      const stock = catalog.get(id)?.available_stock ?? 0;
      const items = quantity <= 0
        ? current.items.filter((item) => item.id !== id)
        : current.items.map((item) => item.id === id
          ? { ...item, quantity: Math.min(quantity, Math.max(item.quantity, stock)) }
          : item);
      return { items, bundles: keepCompleteBundles(items, current.bundles) };
    });
  }

  return {
    cart,
    bundles: state.bundles,
    addToCart: (product) => addProducts([product.id]),
    addBundle,
    updateQuantity,
    removeFromCart: (id) => updateQuantity(id, 0),
    clearCart: () => setCart(emptyCart),
  };
}
