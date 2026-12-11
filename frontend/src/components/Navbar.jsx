import { Link, useNavigate } from 'react-router-dom';
import { Search, ShoppingCart, User, LayoutDashboard, LogOut, Package } from 'lucide-react';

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
    <header className="bg-white border-b border-gray-200 sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Brand Logo */}
        <Link to="/" className="flex items-center gap-2 font-bold text-2xl text-blue-600">
          <span className="bg-blue-600 text-white px-2.5 py-0.5 rounded-lg">P</span>
          <span className="text-gray-900">PITOR</span>
        </Link>

        {/* Search Input */}
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            onSearchSubmit?.(searchQuery);
            navigate('/');
          }}
          className="flex-1 max-w-xl relative"
        >
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search for products..."
            className="w-full pl-4 pr-10 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:border-blue-500"
          />
          <button
            type="submit"
            aria-label="Search products"
            className="absolute right-3 top-2.5 text-gray-400 hover:text-blue-600"
          >
            <Search className="w-4 h-4" />
          </button>
        </form>

        {/* Action Links */}
        <div className="flex items-center gap-5 text-sm font-medium text-gray-700">
          <Link to="/admin" className="flex items-center gap-1.5 hover:text-blue-600">
            <LayoutDashboard className="w-4 h-4" />
            <span>Admin</span>
          </Link>
          <Link to="/cart" className="relative flex items-center gap-1.5 hover:text-blue-600">
            <ShoppingCart className="w-5 h-5" />
            <span>Cart</span>
            {cartCount > 0 && (
              <span className="bg-blue-600 text-white text-xs rounded-full px-1.5 py-0.5">
                {cartCount}
              </span>
            )}
          </Link>
          {authUser ? (
            <div className="flex items-center gap-3">
              <Link to="/orders" className="flex items-center gap-1.5 hover:text-blue-600">
                <Package className="w-4 h-4" />
                <span>My Orders</span>
              </Link>
              <span className="hidden sm:inline text-gray-600">{authUser.name}</span>
              <button
                type="button"
                onClick={onLogout}
                className="flex items-center gap-1.5 hover:text-blue-600"
              >
                <LogOut className="w-4 h-4" />
                <span>Logout</span>
              </button>
            </div>
          ) : (
            <Link to="/login" className="flex items-center gap-1.5 hover:text-blue-600">
              <User className="w-5 h-5" />
              <span>Login</span>
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
