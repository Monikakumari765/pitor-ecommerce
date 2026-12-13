import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './auth/AuthContext';
import { firebaseAuth } from './auth/firebase';
import Toast from './components/Toast';
import RequireSignIn from './components/RequireSignIn';
import { useCart } from './hooks/useCart';
import { useSavedDeliveryAddresses } from './hooks/useSavedDeliveryAddresses';
import { deliveryStorageScope } from './utils/deliveryLocation';
import { useDeliveryZone } from './hooks/useDeliveryZone';
import { useToast } from './hooks/useToast';
import { useProductRequests } from './hooks/useProductRequests';
import Navbar from './components/Navbar';
import GoogleLinkDialog from './components/GoogleLinkDialog';
import DeliveryLocationModal from './components/DeliveryLocationModal';
import QuickCartDrawer from './components/QuickCartDrawer';
import ProductRequestModal from './components/ProductRequestModal';
import StoreFooter from './components/StoreFooter';
import NewsletterSignup from './components/NewsletterSignup';
import HomePage from './pages/store/HomePage';
import BundleBuilderPage from './pages/store/BundleBuilderPage';
import CartPage from './pages/store/CartPage';
import CheckoutPage from './pages/store/CheckoutPage';
import LoginPage from './pages/store/LoginPage';
import MyOrdersPage from './pages/store/MyOrdersPage';
import OrderConfirmationPage from './pages/store/OrderConfirmationPage';
import ProductRequestsPage from './pages/store/ProductRequestsPage';
import { fetchOrders, fetchProducts } from './services/api';
import { catalogPreview } from './data/catalogPreview';
import { withCatalogSampleRating } from './data/catalogSampleReviews';

const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard'));
const StoreInfoPage = lazy(() => import('./pages/store/StoreInfoPage'));
const emptyProducts = [];

function ScrollToTop() {
  const { pathname } = useLocation();

  useLayoutEffect(() => {
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    return () => { window.history.scrollRestoration = previous; };
  }, []);

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [pathname]);

  return null;
}

function App() {
  const {
    user, authLoading, isAuthenticated,
    logout, signInWithGoogle, googleSyncError, retryGoogleSync, googleRedirect, clearGoogleRedirect, confirmGoogleLink,
  } = useAuth();
  const authReady = !authLoading;
  const authUser = isAuthenticated ? user : null;
  const accountAccess = { authLoading, isAuthenticated };
  const [toast, notify] = useToast();
  useEffect(() => {
    if (authLoading || !googleRedirect?.linkGoogle) return;
    notify(googleRedirect.user
      ? 'Google is connected to your Pitor account.'
      : googleRedirect.error?.response?.data?.error || 'Could not connect Google. Try again.');
    clearGoogleRedirect();
  }, [authLoading, clearGoogleRedirect, googleRedirect, notify]);
  const deliveryAccount = deliveryStorageScope(authUser, authReady);
  const [delivery, selectDeliveryZone] = useDeliveryZone(deliveryAccount);
  const addressBook = useSavedDeliveryAddresses(deliveryAccount);
  const deliveryZone = delivery.zone;
  const [shopDialog, setShopDialog] = useState(null);
  const [requestPrefill, setRequestPrefill] = useState(null);
  const productRequests = useProductRequests(deliveryAccount, Boolean(authUser));
  const [liveCatalog, setLiveCatalog] = useState(null);
  const products = liveCatalog ?? catalogPreview;
  const { cart, bundles, addToCart, addBundle, clearCart, removeFromCart, updateQuantity } = useCart(liveCatalog ?? emptyProducts);
  const [orders, setOrders] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [backendError, setBackendError] = useState('');
  const [ordersError, setOrdersError] = useState('');
  const isAdmin = authUser?.role === 'ADMIN';

  const refreshData = useCallback(async (signal) => {
    try {
      const liveProducts = await fetchProducts({}, signal);
      if (signal?.aborted) return false;
      setLiveCatalog(liveProducts.map(withCatalogSampleRating));
      setBackendError('');
      return true;
    } catch (error) {
      if (signal?.aborted) return false;
      console.error('Unable to load storefront data from the backend:', error);
      setBackendError(
        'The Go backend is unavailable. Check that it is running at the configured API URL.',
      );
      return false;
    } finally {
      if (!signal?.aborted) setIsLoading(false);
    }
  }, []);

  const refreshAdminOrders = useCallback(async (signal) => {
    try {
      const liveOrders = await fetchOrders(signal);
      if (signal?.aborted) return false;
      setOrders(liveOrders);
      setOrdersError('');
      return true;
    } catch {
      if (!signal?.aborted) setOrdersError('Could not load orders.');
      return false;
    }
  }, []);

  const refreshAdminData = useCallback(async () => {
    const [catalogLoaded, ordersLoaded] = await Promise.all([refreshData(), refreshAdminOrders()]);
    return catalogLoaded && ordersLoaded;
  }, [refreshData, refreshAdminOrders]);

  useEffect(() => {
    const controller = new AbortController();
    let retry;
    const start = window.setTimeout(async () => {
      if (!await refreshData(controller.signal) && !controller.signal.aborted) {
        retry = window.setTimeout(() => void refreshData(controller.signal), 4000);
      }
    }, 0);
    return () => {
      window.clearTimeout(start);
      window.clearTimeout(retry);
      controller.abort();
    };
  }, [refreshData]);

  useEffect(() => {
    if (!isAdmin) return undefined;
    const controller = new AbortController();
    const start = window.setTimeout(() => void refreshAdminOrders(controller.signal), 0);
    return () => {
      window.clearTimeout(start);
      controller.abort();
    };
  }, [isAdmin, refreshAdminOrders]);

  const isChoosingLocation = shopDialog === 'location' || shopDialog === 'cart-location';
  const closeLocation = () => setShopDialog(shopDialog === 'cart-location' ? 'cart' : null);
  const cartCount = cart.reduce((total, item) => total + item.quantity, 0);

  function openProductRequest(name = '', category = '') {
    setRequestPrefill({ name, category });
    setShopDialog('product-request');
  }

  const previousCart = useRef({ count: cartCount, bundleCount: bundles.length });
  useEffect(() => {
    const { count, bundleCount } = previousCart.current;
    previousCart.current = { count: cartCount, bundleCount: bundles.length };
    const change = cartCount - count;
    if (bundles.length > bundleCount) notify('Bundle added to your cart.');
    else if (change > 0) notify(change === 1 ? 'Item added to your cart.' : `${change} items added to your cart.`);
    else if (cartCount > 0 && bundles.length < bundleCount) notify('Bundle savings updated after removing an item.');
    else if (change < 0) notify('Cart updated.');
  }, [cartCount, bundles.length, notify]);

  async function handleLogout() {
    try {
      await logout();
      notify('Signed out.');
    } catch {
      notify('Could not sign out. Try again.');
    }
  }

  async function connectGoogle(destination) {
    try {
      if (await signInWithGoogle(destination, true)) notify('Google is connected to your Pitor account.');
    } catch (error) {
      notify(error.response?.data?.error || (error.code === 'auth/popup-closed-by-user'
        ? 'Google connection was cancelled.' : 'Could not connect Google. Try again.'));
    }
  }

  return (
    <BrowserRouter>
      <ScrollToTop />
      <Navbar
        cartCount={cartCount}
        deliveryZone={deliveryZone}
        onChooseLocation={() => setShopDialog('location')}
        onOpenCart={() => setShopDialog('cart')}
        onRequestProduct={openProductRequest}
        onLogout={handleLogout}
        onConnectGoogle={firebaseAuth ? connectGoogle : undefined}
      />
      {authUser?.provider === 'google' && googleSyncError?.linkRequired && (
        <GoogleLinkDialog
          key={authUser.uid}
          email={authUser.email}
          onConfirm={async (password) => {
            await confirmGoogleLink(password);
            notify('Google is connected to your Pitor account.');
          }}
          onCancel={logout}
        />
      )}
      {authUser?.provider === 'google' && googleSyncError && !googleSyncError.linkRequired && (
        <div role="status" className="mx-auto mt-4 flex max-w-7xl flex-wrap items-center gap-3 px-4 text-sm text-stone-700">
          <p>{googleSyncError.message}</p>
          <button type="button" onClick={retryGoogleSync} className="font-semibold text-forest underline">Retry sync</button>
        </div>
      )}
      {isChoosingLocation && (
        <DeliveryLocationModal
          key={deliveryAccount}
          delivery={delivery}
          addressBook={addressBook}
          onSelect={selectDeliveryZone}
          onClose={closeLocation}
        />
      )}
      {shopDialog === 'cart' && (
        <QuickCartDrawer
          cart={cart}
          bundles={bundles}
          products={products}
          toast={toast}
          deliveryZone={deliveryZone}
          updateQuantity={updateQuantity}
          onChooseLocation={() => setShopDialog('cart-location')}
          onClose={() => setShopDialog(null)}
        />
      )}
      {shopDialog === 'product-request' && (
        <ProductRequestModal
          key={deliveryAccount}
          prefill={requestPrefill}
          accountEmail={authUser?.email}
          onClose={() => setShopDialog(null)}
          submitRequest={productRequests.submit}
          requests={productRequests.requests}
          toast={toast}
          notify={notify}
        />
      )}
      {!liveCatalog ? (
        <div role="status" className="border-b border-warm bg-paper px-4 py-2 text-center text-sm text-forest">
          {isLoading ? 'Connecting to the shop. Browse the catalog while prices and stock load.' : 'You’re viewing the catalog preview. Connect to see live prices and stock or add items to your cart.'}
          {!isLoading && <button type="button" className="ml-2 font-semibold underline" onClick={() => {
            setIsLoading(true);
            void refreshData();
          }}>Retry connection</button>}
        </div>
      ) : backendError && (
        <div
          role="alert"
          className="bg-red-50 px-4 py-3 text-center text-sm font-medium text-red-800"
        >
          {backendError}
          <button
            type="button"
            onClick={() => {
              setIsLoading(true);
              void refreshData();
            }}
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
              key={authUser?.uid ?? authUser?.id ?? 'guest'}
              authUser={authUser}
              notify={notify}
              toast={toast}
              delivery={delivery}
              onSelectDeliveryZone={selectDeliveryZone}
              addToCart={addToCart}
              updateQuantity={updateQuantity}
              cart={cart}
              products={products}
              isLoading={isLoading && products.length === 0}
              catalogError={backendError}
              refreshProducts={refreshData}
              onRequestProduct={openProductRequest}
            />
          }
        />
        <Route
          path="/bundles"
          element={
            <BundleBuilderPage
              products={products}
              cart={cart}
              isLoading={isLoading && products.length === 0}
              catalogError={backendError}
              onAddBundle={(ids) => {
                if (!addBundle(ids)) return false;
                setShopDialog('cart');
                return true;
              }}
            />
          }
        />
        <Route
          path="/cart"
          element={
            <CartPage
              cart={cart}
              bundles={bundles}
              deliveryZone={deliveryZone}
              onChooseLocation={() => setShopDialog('location')}
              updateQuantity={updateQuantity}
              removeFromCart={removeFromCart}
            />
          }
        />
        <Route
          path="/checkout"
          element={
            <RequireSignIn {...accountAccess} allowGuests>
              <CheckoutPage
                authUser={authUser}
                accountScope={deliveryAccount}
                deliveryZone={deliveryZone}
                localDeliveryAddresses={addressBook.addresses}
                cart={cart}
                bundles={bundles}
                clearCart={clearCart}
                notify={notify}
              />
            </RequireSignIn>
          }
        />
        <Route
          path="/order-confirmation/:orderId"
          element={
            <OrderConfirmationPage user={authUser} authReady={authReady} />
          }
        />
        <Route path="/account/orders" element={
          <RequireSignIn {...accountAccess}>
            <MyOrdersPage key={deliveryAccount} user={authUser} refreshData={refreshData} />
            </RequireSignIn>
        } />
        <Route path="/orders" element={<Navigate to="/account/orders" replace />} />
        <Route
          path="/account/product-requests"
          element={
            <RequireSignIn {...accountAccess} allowGuests>
              <ProductRequestsPage key={deliveryAccount} {...productRequests} onRequestProduct={openProductRequest} />
            </RequireSignIn>
          }
        />
        <Route
          path="/info/:topic"
          element={(
            <Suspense fallback={<p role="status" className="p-8 text-sm text-stone-600">Loading store information…</p>}>
              <StoreInfoPage onChooseLocation={() => setShopDialog('location')} onRequestProduct={openProductRequest} />
            </Suspense>
          )}
        />
        <Route
          path="/admin"
          element={
            <RequireSignIn {...accountAccess}>
              {isAdmin ? (
                <Suspense fallback={<p role="status" className="p-8 text-sm text-gray-600">Loading dashboard…</p>}>
                  {ordersError && (
                    <p role="alert" className="bg-red-50 px-4 py-3 text-center text-sm text-red-800">
                      {ordersError}
                      <button type="button" onClick={() => void refreshAdminOrders()} className="ml-3 underline">Retry</button>
                    </p>
                  )}
                  <AdminDashboard products={liveCatalog ?? emptyProducts} orders={orders} refreshData={refreshAdminData} />
                </Suspense>
              ) : <Navigate to="/" replace />}
            </RequireSignIn>
          }
        />
        <Route path="/login" element={
          <LoginPage
            notify={notify}
          />
        } />
      </Routes>
      <NewsletterSignup accountEmail={authUser?.email} notify={notify} />
      <StoreFooter onRequestProduct={openProductRequest} />
      {!shopDialog && <Toast message={toast} aboveNavigation />}
    </BrowserRouter>
  );
}

export default App;
