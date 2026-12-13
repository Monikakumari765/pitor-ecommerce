import { Link, useLocation } from 'react-router-dom';
import { useEffect, useRef, useState } from 'react';
import { Heart, ChevronDown, ShoppingBag, User, LayoutDashboard, LogOut, Package, MapPin, Moon, Sun, List, Plus } from 'lucide-react';
import { useColorTheme } from '../hooks/useColorTheme';

export default function Navbar({
  cartCount = 0,
  authUser,
  authReady,
  onLogout,
  deliveryZone,
  onChooseLocation,
  onOpenCart,
  onRequestProduct,
}) {
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef(null);
  const profileButton = useRef(null);
  const location = useLocation();
  const { isDark, toggleTheme } = useColorTheme();
  const profileName = authUser?.displayName || authUser?.name || authUser?.email;

  useEffect(() => {
    if (!profileOpen) return undefined;
    function closeOutside(event) {
      if (!profileRef.current?.contains(event.target)) setProfileOpen(false);
    }
    function closeOnEscape(event) {
      if (event.key === 'Escape') {
        setProfileOpen(false);
        profileButton.current?.focus();
      }
    }
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [profileOpen]);

  return (
    <header className="store-header sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 store-header-inner">
        <Link to="/" className="store-brand">
          <span className="store-brand-mark">P</span>
          <span className="text-ink">pitor.</span>
        </Link>
        <button type="button" onClick={onChooseLocation} aria-haspopup="dialog" className="store-location-trigger flex w-full min-w-0 items-center gap-2 justify-self-start rounded-store border border-warm bg-paper px-3 py-2 text-left text-forest hover:bg-cream sm:max-w-xs">
          <MapPin aria-hidden="true" className="size-4 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-bold leading-tight">
              {deliveryZone?.headerLabel || 'Delivery location'}
            </span>
            <span className="mt-0.5 block truncate text-xs text-stone-700">
              {deliveryZone ? `${deliveryZone.label ? `${deliveryZone.label} - ` : ''}${deliveryZone.pincode}, ${deliveryZone.district}`
                : 'Select delivery location'}
            </span>
          </span>
          <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
        </button>

        {/* Action Links */}
        <div className="store-actions">
          <button type="button" aria-label="Dark mode" aria-pressed={isDark} title={isDark ? 'Switch to light mode' : 'Switch to dark mode'} onClick={toggleTheme} className="store-theme-toggle">
            {isDark ? <Sun className="size-4" aria-hidden="true" /> : <Moon className="size-4" aria-hidden="true" />}
          </button>
          {authUser?.role === 'ADMIN' && <Link to="/admin" aria-label="Admin dashboard" className="flex items-center gap-1.5 hover:text-forest">
            <LayoutDashboard className="w-4 h-4" />
            <span>Admin</span>
          </Link>}
          <button type="button" onClick={onOpenCart} aria-haspopup="dialog" aria-label={`Cart, ${cartCount} ${cartCount === 1 ? 'item' : 'items'}`} className="relative flex items-center gap-1.5 hover:text-forest">
            <ShoppingBag className="w-5 h-5" />
            <span className="hidden sm:inline">Cart</span>
            {cartCount > 0 && (
              <span className="store-cart-count">
                {cartCount}
              </span>
            )}
          </button>
          {authUser ? (
            <div className="relative" ref={profileRef}>
              <button ref={profileButton} type="button" aria-expanded={profileOpen} aria-controls="profile-links" aria-label={`Account for ${profileName}`} onClick={() => setProfileOpen((open) => !open)} className="flex items-center gap-2 rounded-full px-1 py-1 hover:bg-cream">
                {authUser.photoURL ? (
                  <img src={authUser.photoURL} alt="" referrerPolicy="no-referrer" className="size-8 rounded-full bg-cream object-cover" />
                ) : <User aria-hidden="true" className="size-5 text-forest" />}
                <span className="hidden max-w-32 truncate md:inline">{profileName}</span>
                <ChevronDown aria-hidden="true" className="size-4" />
              </button>
              {profileOpen && (
                <div id="profile-links" className="absolute right-0 top-full mt-2 w-48 rounded-store border border-warm bg-paper p-1.5 shadow-md">
                  <p className="truncate px-3 py-2 text-xs font-semibold text-stone-600">{profileName}</p>
                  <Link to="/orders" onClick={() => setProfileOpen(false)} className="flex items-center gap-2 rounded-md px-3 py-2 hover:bg-cream"><Package className="size-4" aria-hidden="true" /> My Orders</Link>
                  <Link to="/?wishlist=1#catalog" onClick={() => setProfileOpen(false)} className="flex items-center gap-2 rounded-md px-3 py-2 hover:bg-cream"><Heart className="size-4" aria-hidden="true" /> Wishlist</Link>
                  <Link to="/account/product-requests" onClick={() => setProfileOpen(false)} className="flex items-center gap-2 rounded-md px-3 py-2 hover:bg-cream"><List className="size-4 shrink-0" aria-hidden="true" /> My Product Requests</Link>
                  <button type="button" aria-haspopup="dialog" onClick={() => { setProfileOpen(false); onRequestProduct(); }} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left hover:bg-cream"><Plus className="size-4 shrink-0" aria-hidden="true" /> Request a Product</button>
                  <button type="button" onClick={() => { setProfileOpen(false); void onLogout(); }} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left hover:bg-cream"><LogOut className="size-4" aria-hidden="true" /><span className="!inline">Logout</span></button>
                </div>
              )}
            </div>
          ) : authReady && (
            <Link to="/login" state={location.pathname === '/login' ? location.state : { from: location.pathname + location.search + location.hash }} aria-label="Sign in" className="flex items-center gap-1.5 hover:text-forest">
              <User className="w-5 h-5" />
              <span className="!inline">Sign In</span>
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
