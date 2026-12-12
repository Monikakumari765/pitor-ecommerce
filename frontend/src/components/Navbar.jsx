import { Link, useNavigate } from 'react-router-dom';
import { Search, ShoppingBag, User, LayoutDashboard, LogOut, Package, MapPin, Zap } from 'lucide-react';

export default function Navbar({
  cartCount = 0,
  searchQuery,
  setSearchQuery,
  onSearchSubmit,
  authUser,
  onLogout,
  deliveryZone,
  onChooseLocation,
  onOpenCart,
}) {
  const navigate = useNavigate();

  return (
    <header className="store-header sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 store-header-inner">
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
          <Link to="/" className="store-brand">
            <span className="store-brand-mark">P</span>
            <span className="text-ink">pitor.</span>
          </Link>
          <button type="button" onClick={onChooseLocation} aria-haspopup="dialog" className="flex min-w-0 items-center gap-1.5 rounded-full border border-warm bg-cream px-2.5 py-1.5 text-left text-xs font-semibold text-forest hover:bg-blue-50">
            {deliveryZone?.express_available ? <Zap aria-hidden="true" className="size-3 shrink-0 text-gold" /> : <MapPin aria-hidden="true" className="size-3 shrink-0" />}
            <span>{deliveryZone?.express_available
              ? `${deliveryZone.eta_minutes} mins · ${deliveryZone.city} ${deliveryZone.pincode}`
              : deliveryZone ? `Standard · ${deliveryZone.pincode}` : 'Check delivery'}</span>
          </button>
        </div>

        {/* Search Input */}
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            onSearchSubmit?.(searchQuery);
            navigate('/');
          }}
          className="store-search"
        >
          <input
            type="search"
            aria-label="Search products"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search the shop"
            className="w-full rounded-full border border-stone-200 bg-stone-50 py-2.5 pl-4 pr-11 text-sm"
          />
          <button
            type="submit"
            aria-label="Search products"
            className="absolute right-4 top-3 text-gray-400 hover:text-forest"
          >
            <Search className="w-4 h-4" />
          </button>
        </form>

        {/* Action Links */}
        <div className="store-actions">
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
            <div className="contents">
              <Link to="/orders" aria-label="My orders" className="flex items-center gap-1.5 hover:text-forest">
                <Package className="w-4 h-4" />
                <span>My Orders</span>
              </Link>
              <span className="hidden lg:inline text-gray-600">{authUser.name}</span>
              <button
                type="button"
                onClick={onLogout}
                aria-label="Log out"
                className="flex items-center gap-1.5 hover:text-forest"
              >
                <LogOut className="w-4 h-4" />
                <span>Logout</span>
              </button>
            </div>
          ) : (
            <Link to="/login" aria-label="Log in" className="flex items-center gap-1.5 hover:text-forest">
              <User className="w-5 h-5" />
              <span>Login</span>
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
