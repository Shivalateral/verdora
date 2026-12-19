import { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Leaf,
  Search,
  ShoppingBag,
  User,
  Menu,
  X,
  LogOut,
  Package,
  MapPin,
  Heart,
} from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import { useWishlist } from '@/context/WishlistContext';

const NAV_LINKS = [
  { to: '/products', label: 'Shop All', category: null },
  { to: '/products?category=vegetables', label: 'Vegetables', category: 'vegetables' },
  { to: '/products?category=fruits', label: 'Fruits', category: 'fruits' },
  { to: '/products?category=dry-fruits', label: 'Dry Fruits', category: 'dry-fruits' },
  { to: '/products?category=fresh-meat', label: 'Fresh Meat', category: 'fresh-meat' },
  { to: '/products?category=milk-and-dairy', label: 'Dairy', category: 'milk-and-dairy' },
  { to: '/products?category=groceries', label: 'Pantry', category: 'groceries' },
];

export function Navbar() {
  const { user, logout, hasRole } = useAuth();
  const { cart } = useCart();
  const { items: wishlistItems } = useWishlist();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchTerm, setSearchTerm] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  const itemCount = cart?.item_count ?? 0;

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 18);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const { data: settingsData } = useQuery({
    queryKey: ['storefront-settings'],
    queryFn: () => apiRequest('/storefront/settings'),
    staleTime: 60_000,
  });

  const brandName = settingsData?.settings?.business_name || 'REALONE GROCERY';
  const currentParams = new URLSearchParams(location.search);
  const activeCategory = location.pathname === '/products' ? currentParams.get('category') : undefined;

  const handleSearch = (e) => {
    e.preventDefault();
    const q = searchTerm.trim();
    if (q) {
      try {
        const prev = JSON.parse(localStorage.getItem('verdora_search_history') || '[]');
        const next = [q, ...prev.filter((x) => x !== q)].slice(0, 6);
        localStorage.setItem('verdora_search_history', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
    }
    navigate(q ? `/products?search=${encodeURIComponent(q)}` : '/products');
    setMobileOpen(false);
  };

  return (
    <header
      className={`sticky top-0 z-40 transition-all duration-300 ${
        scrolled
          ? 'glass-surface border-b border-forest-900/15 shadow-[0_10px_30px_-18px_rgba(11,25,18,0.22)]'
          : 'bg-cream-50/95 border-b border-forest-900/8'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className={`flex items-center justify-between gap-2 sm:gap-4 transition-all duration-300 ${scrolled ? 'h-16' : 'h-16 md:h-20'}`}>
          <Link to="/" className="flex items-center gap-2 sm:gap-2.5 shrink-0 group min-w-0">
            <motion.div
              whileHover={{ rotate: -8, scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 360, damping: 20 }}
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-forest-900 text-cream-50 flex items-center justify-center shadow-md group-hover:bg-forest-800 transition-colors shrink-0"
            >
              <Leaf className="w-4 h-4 sm:w-5 sm:h-5 text-citrus-400" />
            </motion.div>
            <div className="min-w-0">
              <span className="font-display text-lg sm:text-xl font-bold tracking-tight text-forest-950 block leading-none truncate">
                {brandName}
              </span>
              <span className="hidden sm:block text-[10px] uppercase tracking-[0.2em] text-forest-600 font-semibold whitespace-nowrap">
                Hyderabad Grocer
              </span>
            </div>
          </Link>

          <nav className="hidden lg:flex items-center gap-1 text-sm font-medium text-charcoal-700">
            {NAV_LINKS.map((link) => {
              const isActive =
                location.pathname === '/products' &&
                ((link.category === null && !activeCategory) || activeCategory === link.category);
              return (
                <Link
                  key={link.to}
                  to={link.to}
                  className={`relative px-2.5 py-1.5 rounded-full transition-colors ${
                    isActive ? 'text-forest-950 font-semibold' : 'hover:text-forest-800'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="nav-active-pill"
                      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                      className="absolute inset-0 rounded-full bg-forest-100/90 -z-10"
                    />
                  )}
                  {link.label}
                </Link>
              );
            })}
            <Link
              to="/offers"
              className={`relative px-2.5 py-1.5 rounded-full transition-colors ${
                location.pathname === '/offers'
                  ? 'bg-citrus-400/30 text-forest-950 font-bold'
                  : 'text-forest-700 font-semibold hover:text-forest-950'
              }`}
            >
              Offers
            </Link>
          </nav>

          <form onSubmit={handleSearch} className="hidden md:flex flex-1 max-w-xs lg:max-w-[260px] relative">
            <Search className="w-4 h-4 text-forest-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search spinach, mango, ghee..."
              className="w-full pl-10 pr-4 py-2 text-sm rounded-full bg-cream-100/90 border border-forest-900/10 focus:outline-none focus:ring-2 focus:ring-forest-600/30 focus:bg-white transition"
            />
          </form>

          <div className="flex items-center gap-2 sm:gap-2.5">
            {user && hasRole('CUSTOMER') && (
              <motion.div whileTap={{ scale: 0.92 }}>
                <Link
                  to="/profile"
                  className="hidden sm:inline-flex items-center gap-1 p-2 rounded-full hover:bg-cream-200 text-charcoal-800 transition"
                  title="Wishlist"
                  aria-label="Wishlist"
                >
                  <Heart className="w-4 h-4 text-forest-800" />
                  {wishlistItems.length > 0 && (
                    <span className="text-[11px] font-bold text-forest-900">{wishlistItems.length}</span>
                  )}
                </Link>
              </motion.div>
            )}

            {(!user || hasRole('CUSTOMER')) && (
              <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.95 }} className="shrink-0">
                <Link
                  to="/cart"
                  className="relative inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-2 rounded-full bg-cream-100 hover:bg-forest-100 text-forest-950 text-sm font-semibold border border-forest-900/10 transition whitespace-nowrap"
                  aria-label="Shopping cart"
                >
                  <ShoppingBag className="w-4 h-4 text-forest-800" />
                  <span className="hidden sm:inline">Basket</span>
                  <motion.span
                    key={itemCount}
                    initial={{ scale: 0.7 }}
                    animate={{ scale: 1 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 18 }}
                    className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 text-xs font-bold rounded-full bg-forest-900 text-citrus-400"
                  >
                    {itemCount}
                  </motion.span>
                </Link>
              </motion.div>
            )}

            {user ? (
              <div className="hidden sm:flex items-center gap-2">
                {hasRole('CUSTOMER') && (
                  <Link
                    to="/orders"
                    className="p-2 rounded-full hover:bg-cream-200 text-charcoal-800 transition"
                    title="My Orders"
                    aria-label="My Orders"
                  >
                    <Package className="w-4 h-4" />
                  </Link>
                )}
                <Link
                  to="/profile"
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-forest-900/15 hover:bg-cream-100 text-xs font-semibold text-forest-950 transition"
                >
                  <User className="w-3.5 h-3.5 text-forest-700" />
                  <span className="max-w-[100px] truncate">{user.full_name.split(' ')[0]}</span>
                </Link>
                <button
                  onClick={logout}
                  className="p-2 rounded-full hover:bg-red-50 text-charcoal-700 hover:text-red-700 transition"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.96 }} className="shrink-0">
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-full bg-forest-900 text-cream-50 text-xs sm:text-sm font-semibold hover:bg-forest-800 transition shadow-sm whitespace-nowrap"
                >
                  Sign In
                </Link>
              </motion.div>
            )}

            <button
              onClick={() => setMobileOpen((v) => !v)}
              className="lg:hidden p-2 rounded-xl hover:bg-cream-200 text-forest-950 transition"
              aria-label="Toggle menu"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="lg:hidden overflow-hidden border-t border-forest-900/10 bg-cream-50"
          >
            <div className="px-4 py-4 space-y-3">
              <form onSubmit={handleSearch} className="relative">
                <Search className="w-4 h-4 text-forest-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search fresh groceries..."
                  className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl bg-white border border-forest-900/15"
                />
              </form>
              <div className="grid grid-cols-2 gap-2 text-sm font-medium">
                {NAV_LINKS.map((link) => (
                  <Link
                    key={link.to}
                    to={link.to}
                    onClick={() => setMobileOpen(false)}
                    className="p-2.5 rounded-xl bg-cream-100 hover:bg-forest-100 transition text-forest-950"
                  >
                    {link.label}
                  </Link>
                ))}
                <Link
                  to="/offers"
                  onClick={() => setMobileOpen(false)}
                  className="p-2.5 rounded-xl bg-citrus-400/20 text-forest-950 font-semibold"
                >
                  Offers
                </Link>
              </div>
              {user && (
                <div className="pt-2 border-t border-forest-900/10 flex flex-wrap gap-2">
                  {hasRole('CUSTOMER') && (
                    <>
                      <Link to="/orders" onClick={() => setMobileOpen(false)} className="px-3 py-2 rounded-xl bg-cream-200 text-xs font-semibold">My Orders</Link>
                      <Link to="/addresses" onClick={() => setMobileOpen(false)} className="px-3 py-2 rounded-xl bg-cream-200 text-xs font-semibold flex items-center gap-1"><MapPin className="w-3 h-3" /> Addresses</Link>
                    </>
                  )}
                  <Link to="/profile" onClick={() => setMobileOpen(false)} className="px-3 py-2 rounded-xl bg-cream-200 text-xs font-semibold">Profile</Link>
                  <button onClick={() => { logout(); setMobileOpen(false); }} className="px-3 py-2 rounded-xl bg-red-50 text-red-700 text-xs font-semibold">Sign Out</button>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
