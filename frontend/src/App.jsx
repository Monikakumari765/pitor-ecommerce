import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Navbar from './components/Navbar';
import DeliveryLocationModal from './components/DeliveryLocationModal';
import QuickCartDrawer from './components/QuickCartDrawer';
import HomePage from './pages/store/HomePage';
import CartPage from './pages/store/CartPage';
import CheckoutPage from './pages/store/CheckoutPage';
import LoginPage from './pages/store/LoginPage';
import MyOrdersPage from './pages/store/MyOrdersPage';
import { fetchOrders, fetchProducts } from './services/api';

const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard'));

function App() {
  const [authUser, setAuthUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('pitor_user') || 'null');
    } catch {
      return null;
    }
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [submittedSearchQuery, setSubmittedSearchQuery] = useState(null);
  const [deliveryZone, setDeliveryZone] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('pitor_delivery_zone') || 'null');
    } catch {
      return null;
    }
  });
  const [shopDialog, setShopDialog] = useState(null);
  const [cart, setCart] = useState([]);
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [backendError, setBackendError] = useState('');

  const refreshData = useCallback(async () => {
    try {
      const [liveProducts, liveOrders] = await Promise.all([
        fetchProducts(),
        fetchOrders(),
      ]);
      setProducts(liveProducts);
      setOrders(liveOrders);
      setBackendError('');
      return true;
    } catch (error) {
      console.error('Unable to load storefront data from the backend:', error);
      setBackendError(
        'The Go backend is unavailable. Check that it is running at the configured API URL.',
      );
      return false;
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const timerId = window.setTimeout(() => {
      void refreshData();
    }, 0);
    return () => window.clearTimeout(timerId);
  }, [refreshData]);

  const addToCart = (product) => {
    setCart((currentCart) => {
      const currentProduct = products.find((item) => item.id === product.id);
      const existing = currentCart.find((item) => item.id === product.id);
      if (
        !currentProduct ||
        (existing?.quantity ?? 0) >= currentProduct.available_stock
      ) {
        return currentCart;
      }
      if (existing) {
        return currentCart.map((item) =>
          item.id === product.id ? { ...item, quantity: item.quantity + 1 } : item,
        );
      }
      return [...currentCart, { ...product, quantity: 1 }];
    });
  };

  const clearCart = () => setCart([]);

  const removeFromCart = (productId) => {
    setCart((currentCart) => currentCart.filter((item) => item.id !== productId));
  };

  const updateQuantity = (productId, quantity) => {
    if (quantity < 1) {
      removeFromCart(productId);
      return;
    }
    const product = products.find((item) => item.id === productId);
    if (!product) return;
    setCart((currentCart) =>
      currentCart.map((item) =>
        item.id === productId
          ? { ...item, quantity: Math.min(quantity, Math.max(item.quantity, product.available_stock)) }
          : item,
      ),
    );
  };

  const cartCount = cart.reduce((total, item) => total + item.quantity, 0);

  const logout = () => {
    localStorage.removeItem('pitor_token');
    localStorage.removeItem('pitor_user');
    setAuthUser(null);
  };

  return (
    <BrowserRouter>
      <Navbar
        cartCount={cartCount}
        deliveryZone={deliveryZone}
        onChooseLocation={() => setShopDialog('location')}
        onOpenCart={() => setShopDialog('cart')}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        onSearchSubmit={setSubmittedSearchQuery}
        authUser={authUser}
        onLogout={logout}
      />
      {shopDialog === 'location' && (
        <DeliveryLocationModal
          deliveryZone={deliveryZone}
          onSelect={(zone) => {
            setDeliveryZone(zone);
            setShopDialog(null);
            try { localStorage.setItem('pitor_delivery_zone', JSON.stringify(zone)); } catch { /* Location still works for this visit. */ }
          }}
          onClose={() => setShopDialog(null)}
        />
      )}
      {shopDialog === 'cart' && (
        <QuickCartDrawer
          cart={cart}
          products={products}
          deliveryZone={deliveryZone}
          updateQuantity={updateQuantity}
          onChooseLocation={() => setShopDialog('location')}
          onClose={() => setShopDialog(null)}
        />
      )}
      {backendError && (
        <div
          role="alert"
          className="bg-red-50 px-4 py-3 text-center text-sm font-medium text-red-800"
        >
          {shopDialog === 'location' && (
        <DeliveryLocationModal
          deliveryZone={deliveryZone}
          onSelect={(zone) => {
            setDeliveryZone(zone);
            setShopDialog(null);
            try { localStorage.setItem('pitor_delivery_zone', JSON.stringify(zone)); } catch { /* Location still works for this visit. */ }
          }}
          onClose={() => setShopDialog(null)}
        />
      )}
      {shopDialog === 'cart' && (
        <QuickCartDrawer
          cart={cart}
          products={products}
          deliveryZone={deliveryZone}
          updateQuantity={updateQuantity}
          onChooseLocation={() => setShopDialog('location')}
          onClose={() => setShopDialog(null)}
        />
      )}
      {backendError}
          <button
            type="button"
            onClick={refreshData}
            className="ml-3 underline underline-offset-2"
          >
            Retry
          </button>
        </div>
      )}
      <Routes>
        <Route
          path="/"
          element={
            <HomePage
              key={authUser?.id ?? 'guest'}
              authUser={authUser}
              searchQuery={searchQuery}
              submittedSearchQuery={submittedSearchQuery}
              addToCart={addToCart}
              updateQuantity={updateQuantity}
              cart={cart}
              clearSearch={() => {
                setSearchQuery('');
                setSubmittedSearchQuery('');
              }}
              products={products}
              isLoading={isLoading}
              refreshProducts={refreshData}
            />
          }
        />
        <Route
          path="/cart"
          element={
            <CartPage
              cart={cart}
              updateQuantity={updateQuantity}
              removeFromCart={removeFromCart}
            />
          }
        />
        <Route
          path="/checkout"
          element={
            <CheckoutPage
              key={authUser?.id ?? 'guest'}
              authUser={authUser}
              cart={cart}
              clearCart={clearCart}
              refreshData={refreshData}
            />
          }
        />
        <Route
          path="/orders"
          element={
            authUser ? (
              <MyOrdersPage refreshData={refreshData} />
            ) : (
              <Navigate to="/login" replace />
            )
          }
        />
        <Route
          path="/admin"
          element={
            authUser?.role === 'ADMIN' ? (
              <Suspense fallback={<p role="status" className="p-8 text-sm text-gray-600">Loading dashboard…</p>}>
                <AdminDashboard
                  products={products}
                  orders={orders}
                  refreshData={refreshData}
                />
              </Suspense>
            ) : (
              <Navigate to="/login" replace />
            )
          }
        />
        <Route path="/login" element={<LoginPage onAuthenticated={setAuthUser} />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
