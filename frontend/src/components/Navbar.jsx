import { Link, useNavigate } from 'react-router-dom';
import { Search, ShoppingBag, User, LayoutDashboard, LogOut, Package } from 'lucide-react';

export default function Navbar({
  cartCount = 0,
  searchQuery,
  setSearchQuery,
  onSearchSubmit,
  authUser,
  onLogout,
}) {
  const navigate = useNavigate();

  return (
    <header className="store-header sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 store-header-inner">
        {/* Brand Logo */}
        <Link to="/" className="store-brand">
          <span className="store-brand-mark">P</span>
          <span className="text-gray-900">pitor.</span>
        </Link>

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
            className="absolute right-4 top-3 text-gray-400 hover:text-blue-600"
          >
            <Search className="w-4 h-4" />
          </button>
        </form>

        {/* Action Links */}
        <div className="store-actions">
          {authUser?.role === 'ADMIN' && <Link to="/admin" aria-label="Admin dashboard" className="flex items-center gap-1.5 hover:text-blue-600">
            <LayoutDashboard className="w-4 h-4" />
            <span>Admin</span>
          </Link>}
          <Link to="/cart" aria-label={`Cart, ${cartCount} ${cartCount === 1 ? 'item' : 'items'}`} className="relative flex items-center gap-1.5 hover:text-blue-600">
            <ShoppingBag className="w-5 h-5" />
            <span>Cart</span>
            {cartCount > 0 && (
              <span className="store-cart-count">
                {cartCount}
              </span>
            )}
          </Link>
          {authUser ? (
            <div className="contents">
              <Link to="/orders" aria-label="My orders" className="flex items-center gap-1.5 hover:text-blue-600">
                <Package className="w-4 h-4" />
                <span>My Orders</span>
              </Link>
              <span className="hidden lg:inline text-gray-600">{authUser.name}</span>
              <button
                type="button"
                onClick={onLogout}
                aria-label="Log out"
                className="flex items-center gap-1.5 hover:text-blue-600"
              >
                <LogOut className="w-4 h-4" />
                <span>Logout</span>
              </button>
            </div>
          ) : (
            <Link to="/login" aria-label="Log in" className="flex items-center gap-1.5 hover:text-blue-600">
              <User className="w-5 h-5" />
              <span>Login</span>
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
