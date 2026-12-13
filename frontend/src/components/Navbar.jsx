import { Link, useLocation } from 'react-router-dom';
import { useEffect, useId, useRef, useState } from 'react';
import { Heart, ChevronDown, Home, ShoppingBag, User, LayoutDashboard, LogOut, Package, MapPin, Moon, Sun, List, Plus, Search, Link2 } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { useColorTheme } from '../hooks/useColorTheme';

const menuItem = 'flex w-full items-center gap-2 rounded-md px-3 py-2 text-left hover:bg-cream';

function AccountMenu({ mobile = false, onLogout, onRequestProduct, onConnectGoogle }) {
  const { user, authLoading, isAuthenticated } = useAuth();
  const [open, setOpen] = useState(false);
  const menu = useRef(null);
  const trigger = useRef(null);
  const id = useId();
  const location = useLocation();
  const name = user?.displayName || user?.name || user?.email;

  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = (event) => {
      if (!menu.current?.contains(event.target)) setOpen(false);
    };
    const closeWithEscape = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeWithEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeWithEscape);
    };
  }, [open]);

  const signInState = location.pathname === '/login' ? location.state : { from: location.pathname + location.search + location.hash };
  if (!user) {
    const icon = <User className="size-5 shrink-0" aria-hidden="true" />;
    if (authLoading) return mobile ? <button type="button" disabled className="store-mobile-link">{icon}Account</button> : null;
    return (
      <Link to="/login" state={signInState} className={mobile ? 'store-mobile-link' : 'hidden items-center gap-1.5 hover:text-forest md:flex'} aria-current={location.pathname === '/login' ? 'page' : undefined}>
        {icon}
        <span>{mobile ? 'Account' : 'Sign In'}</span>
      </Link>
    );
  }

  return (
    <div className={mobile ? 'relative min-w-0' : 'relative hidden md:block'} ref={menu}>
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`Account for ${name}`}
        onClick={() => setOpen((current) => !current)}
        className={mobile ? 'store-mobile-link' : 'flex items-center gap-2 rounded-full px-1 py-1 hover:bg-cream'}
      >
        {user.photoURL ? (
          <img src={user.photoURL} alt="" referrerPolicy="no-referrer" className={`${mobile ? 'size-5' : 'size-8'} shrink-0 rounded-full bg-cream object-cover`} />
        ) : <User aria-hidden="true" className="size-5 shrink-0 text-forest" />}
        {mobile ? <span>Account</span> : (
          <>
            <span className="max-w-32 truncate">{name}</span>
            <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
          </>
        )}
      </button>
      {open && (
        <div id={id} className={`store-account-menu absolute w-52 max-w-[calc(100vw-2rem)] rounded-store border border-warm bg-paper p-1.5 text-sm text-ink shadow-md ${mobile ? 'right-0 bottom-full mb-2' : 'top-full right-0 mt-2'}`}>
          <p className="truncate px-3 py-2 text-xs font-semibold text-stone-600">{name}</p>
          {mobile && isAuthenticated && user.role === 'ADMIN' && <Link to="/admin" onClick={() => setOpen(false)} className={menuItem}><LayoutDashboard className="size-4 shrink-0" aria-hidden="true" /> Admin dashboard</Link>}
          <Link to="/account/orders" aria-current={location.pathname === '/account/orders' ? 'page' : undefined} onClick={() => setOpen(false)} className={menuItem}><Package className="size-4 shrink-0" aria-hidden="true" /> My Orders</Link>
          <Link to="/?wishlist=1#catalog" onClick={() => setOpen(false)} className={menuItem}><Heart className="size-4 shrink-0" aria-hidden="true" /> Wishlist</Link>
          <Link to="/account/product-requests" onClick={() => setOpen(false)} className={menuItem}><List className="size-4 shrink-0" aria-hidden="true" /> My Product Requests</Link>
          {isAuthenticated && user.provider === 'password' && onConnectGoogle && (
            <button type="button" onClick={() => { setOpen(false); void onConnectGoogle(location.pathname + location.search + location.hash); }} className={menuItem}>
              <Link2 className="size-4 shrink-0" aria-hidden="true" /> Connect Google
            </button>
          )}
          <button type="button" aria-haspopup="dialog" onClick={() => {
            setOpen(false);
            trigger.current?.focus();
            onRequestProduct();
          }} className={menuItem}><Plus className="size-4 shrink-0" aria-hidden="true" /> Request a Product</button>
          <button type="button" onClick={() => { setOpen(false); void onLogout(); }} className={menuItem}><LogOut className="size-4 shrink-0" aria-hidden="true" /> Sign Out</button>
        </div>
      )}
    </div>
  );
}

export default function Navbar({
  cartCount = 0,
  onLogout,
  deliveryZone,
  onChooseLocation,
  onOpenCart,
  onRequestProduct,
  onConnectGoogle,
}) {
  const location = useLocation();
  const { user, isAuthenticated } = useAuth();
  const { isDark, toggleTheme } = useColorTheme();
  const accountProps = { onLogout, onRequestProduct, onConnectGoogle };
  const cartLabel = `Cart, ${cartCount} ${cartCount === 1 ? 'item' : 'items'}`;
  const displayedCount = cartCount > 99 ? '99+' : cartCount;
  const searchActive = location.pathname === '/' && location.hash === '#store-search';

  return (
    <>
      <header className="store-header sticky top-0 z-50">
        <div className="store-header-inner mx-auto max-w-7xl">
          <Link to="/" className="store-brand" aria-label="Pitor home">
            <span className="store-brand-mark" aria-hidden="true">P</span>
            <span className="text-ink">pitor.</span>
          </Link>
          <button type="button" onClick={onChooseLocation} aria-haspopup="dialog" className="store-location-trigger flex w-full min-w-0 items-center gap-1.5 justify-self-start rounded-store border border-warm bg-paper px-2 py-1.5 text-left text-forest hover:bg-cream md:max-w-xs md:gap-2 md:px-3 md:py-2">
            <MapPin aria-hidden="true" className="size-4 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs leading-tight font-bold md:text-sm">
                {deliveryZone?.headerLabel || 'Delivery location'}
              </span>
              <span className="mt-0.5 block truncate text-xs text-stone-700">
                {deliveryZone ? `${deliveryZone.label ? `${deliveryZone.label} - ` : ''}${deliveryZone.pincode}, ${deliveryZone.district}`
                  : 'Select delivery location'}
              </span>
            </span>
            <ChevronDown aria-hidden="true" className="hidden size-4 shrink-0 sm:block" />
          </button>

          <div className="store-actions">
            <button type="button" aria-label="Dark mode" aria-pressed={isDark} title={isDark ? 'Switch to light mode' : 'Switch to dark mode'} onClick={toggleTheme} className="store-theme-toggle">
              {isDark ? <Sun className="size-4" aria-hidden="true" /> : <Moon className="size-4" aria-hidden="true" />}
            </button>
            {isAuthenticated && user?.role === 'ADMIN' && <Link to="/admin" aria-label="Admin dashboard" className="hidden items-center gap-1.5 hover:text-forest md:flex">
              <LayoutDashboard className="size-4" aria-hidden="true" />
              <span>Admin</span>
            </Link>}
            <button type="button" onClick={onOpenCart} aria-haspopup="dialog" aria-label={cartLabel} className="store-header-cart relative flex items-center justify-center gap-1.5 hover:text-forest">
              <ShoppingBag className="size-5" aria-hidden="true" />
              <span className="hidden md:inline">Cart</span>
              {cartCount > 0 && <span className="store-cart-count" aria-hidden="true">{displayedCount}</span>}
            </button>
            <AccountMenu {...accountProps} />
          </div>
        </div>
      </header>

      <nav className="store-mobile-nav" aria-label="Mobile navigation">
        <Link to="/" className="store-mobile-link" aria-current={location.pathname === '/' && !searchActive ? 'page' : undefined}>
          <Home className="size-5" aria-hidden="true" />
          Home
        </Link>
        <Link to="/#store-search" className="store-mobile-link" aria-current={searchActive ? 'location' : undefined} onClick={() => {
          if (location.pathname === '/') document.getElementById('shop-search-input')?.focus({ preventScroll: true });
        }}>
          <Search className="size-5" aria-hidden="true" />
          Search
        </Link>
        <Link to="/cart" className="store-mobile-link" aria-current={location.pathname === '/cart' || location.pathname === '/checkout' ? 'page' : undefined} aria-label={cartLabel}>
          <span className="relative">
            <ShoppingBag className="size-5" aria-hidden="true" />
            {cartCount > 0 && <span className="store-cart-count" aria-hidden="true">{displayedCount}</span>}
          </span>
          Cart
        </Link>
        <AccountMenu {...accountProps} mobile />
      </nav>
    </>
  );
}
