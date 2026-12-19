import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  motion,
  AnimatePresence,
  useScroll,
  useTransform,
  useSpring,
  useReducedMotion,
} from 'framer-motion';
import {
  ArrowRight,
  Leaf,
  ShieldCheck,
  Truck,
  Clock,
  Sparkles,
  Tag,
  HelpCircle,
  ChevronDown,
  QrCode,
  Snowflake,
  Sprout,
  MapPin,
  Copy,
  Check,
  MessageCircle,
} from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { ProductCard } from '@/components/ProductCard';
import { useToast } from '@/context/ToastContext';

const FAQS = [
  {
    q: 'Where does RealOne Grocery currently deliver?',
    a: 'We dispatch exclusively from our Jubilee Hills Hub (500033) across Hyderabad PIN codes starting with 500. Keeping our circle small lets us pack greens, fruits, and chilled cuts without long warehouse waits.',
  },
  {
    q: 'How are delivery charges and free delivery calculated?',
    a: 'Standard insulated delivery is ₹40.00 across Hyderabad. Orders of ₹699.00 or more automatically receive free delivery at checkout, with no hidden handling fees.',
  },
  {
    q: 'Why does every order include a QR verification code?',
    a: 'Each confirmed order generates a unique QR token on your order screen and GST invoice. Our delivery partner scans or verifies that code at your doorstep so groceries only ever reach the genuine buyer.',
  },
  {
    q: 'Which payment methods can I use right now?',
    a: 'You can pay via Cash on Delivery (COD) or choose UPI, Debit Card, or Credit Card through Razorpay (currently running in verified Test Mode during staging).',
  },
  {
    q: 'How do you keep milk, curd, and fresh meat cool on the way?',
    a: 'Dairy and fresh meat travel in separate insulated bags chilled between 0–4°C, packed apart from dry fruits, pantry staples, and leafy produce.',
  },
];

const JOURNEY_STEPS = [
  {
    step: '01',
    icon: Sprout,
    title: 'Hand-sorted at morning intake',
    desc: 'Every batch of leafy greens, orchard fruit, and pantry staples is checked for ripeness, weight, and live stock count before it appears on the shelf.',
  },
  {
    step: '02',
    icon: Snowflake,
    title: 'Packed by temperature zone',
    desc: 'Dry fruits and staples stay crisp in kraft sleeves; A2 dairy and fresh meat move into 0–4°C insulated crates with sealed order labels.',
  },
  {
    step: '03',
    icon: QrCode,
    title: 'QR-verified Hyderabad drop',
    desc: 'Track exact IST timestamps from confirmation to dispatch. Show your order QR code at the door for a safe, verified handover and GST invoice.',
  },
];

const MARQUEE_ITEMS = [
  'Jubilee Hills Hub • 500033',
  'Exact IST Order Timestamps',
  'QR-Verified Doorstep Handover',
  '0–4°C Chilled Dairy & Meat Crates',
  'Zero Hidden Handling Fees',
  'Live Stock Checks Before Checkout',
  'Fresh Fruits & Dry Fruits Restocked Daily',
];

function FaqItem({ item, isOpen, onToggle }) {
  return (
    <div className="rounded-2xl bg-white border border-forest-900/10 overflow-hidden soft-card-shadow transition-colors hover:border-forest-700/25">
      <button
        type="button"
        onClick={onToggle}
        className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left"
        aria-expanded={isOpen}
      >
        <span className="font-semibold text-sm sm:text-[15px] text-forest-950">{item.q}</span>
        <motion.span
          animate={{ rotate: isOpen ? 180 : 0 }}
          transition={{ duration: 0.22 }}
          className="w-7 h-7 rounded-full bg-cream-100 text-forest-900 flex items-center justify-center shrink-0"
        >
          <ChevronDown className="w-4 h-4" />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <p className="px-5 pb-4 text-xs sm:text-sm text-charcoal-700 leading-relaxed border-t border-forest-900/5 pt-3">
              {item.a}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function HomePage() {
  const prefersReduced = useReducedMotion();
  const { showToast } = useToast();
  const heroRef = useRef(null);
  const [openFaq, setOpenFaq] = useState(0);
  const [copiedCode, setCopiedCode] = useState('');

  const { scrollYProgress: pageProgress } = useScroll();
  const smoothProgress = useSpring(pageProgress, { stiffness: 180, damping: 28, restDelta: 0.001 });

  const { scrollYProgress: heroScroll } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });
  const bgY = useTransform(heroScroll, [0, 1], ['0%', prefersReduced ? '0%' : '18%']);
  const collageY = useTransform(heroScroll, [0, 1], ['0%', prefersReduced ? '0%' : '-10%']);

  const { data: catData } = useQuery({
    queryKey: ['categories'],
    queryFn: () => apiRequest('/categories'),
  });

  const { data: prodData, isLoading } = useQuery({
    queryKey: ['home-products'],
    queryFn: () => apiRequest('/products?page_size=48'),
  });

  const { data: offersData } = useQuery({
    queryKey: ['offers'],
    queryFn: () => apiRequest('/coupons'),
  });

  const [recentlyViewedIds, setRecentlyViewedIds] = useState([]);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('verdora_recently_viewed') || '[]');
      setRecentlyViewedIds(Array.isArray(saved) ? saved : []);
    } catch {
      setRecentlyViewedIds([]);
    }
  }, []);

  const products = prodData?.items || [];
  const categories = catData?.items || [];
  const featured = products.filter((p) => p.is_featured).slice(0, 4);
  const trending = products.filter((p) => p.is_trending).slice(0, 4);
  const seasonal = products.filter((p) => p.is_seasonal).slice(0, 4);
  const recentlyViewed = recentlyViewedIds
    .map((id) => products.find((p) => p.id === id))
    .filter(Boolean)
    .slice(0, 4);

  const handleCopyCoupon = (code) => {
    try {
      navigator.clipboard?.writeText(code);
    } catch {
      // ignore clipboard errors
    }
    setCopiedCode(code);
    showToast(`Copied coupon code ${code}`);
    setTimeout(() => setCopiedCode(''), 2000);
  };

  return (
    <div className="overflow-x-clip bg-cream-50">
      {/* Subtle Top Scroll Progress Bar */}
      {!prefersReduced && (
        <motion.div
          style={{ scaleX: smoothProgress, transformOrigin: '0% 50%' }}
          className="fixed top-0 left-0 right-0 h-[3px] bg-gradient-to-r from-forest-600 via-citrus-400 to-forest-800 z-50 pointer-events-none"
        />
      )}

      {/* 1. Botanical Editorial Hero with Gentle Parallax */}
      <section ref={heroRef} className="relative bg-forest-950 text-cream-50 overflow-hidden">
        <motion.div
          style={{ y: bgY }}
          className="absolute inset-0 scale-110 opacity-30 bg-cover bg-center"
          aria-hidden="true"
        >
          <img
            src="https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=1800&q=80"
            alt=""
            className="w-full h-full object-cover"
          />
        </motion.div>
        <div className="absolute inset-0 bg-gradient-to-br from-forest-950 via-forest-900/92 to-forest-950/88" />
        <div className="absolute inset-0 hero-grain opacity-60 pointer-events-none" />

        {/* Ambient botanical glows */}
        <div className="absolute -top-24 -left-24 w-96 h-96 rounded-full bg-sage-500/15 blur-3xl pointer-events-none animate-verdora-pulse-soft" />
        <div className="absolute bottom-0 right-10 w-80 h-80 rounded-full bg-citrus-400/10 blur-3xl pointer-events-none animate-verdora-pulse-soft" />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <motion.div
              initial={{ opacity: 0, y: 22 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
              className="lg:col-span-7 space-y-6"
            >
              <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-forest-800/85 border border-sage-400/30 text-citrus-400 text-xs font-semibold tracking-wide">
                <MapPin className="w-3.5 h-3.5" />
                <span>Local to Hyderabad • Dispatched from Jubilee Hills</span>
              </div>

              <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.7rem] font-bold tracking-tight leading-[1.06] text-cream-50 text-balance">
                Honest groceries for kitchens that{' '}
                <span className="text-citrus-400 italic font-medium">notice the difference</span>.
              </h1>

              <p className="text-base sm:text-lg text-sage-100/95 max-w-xl leading-relaxed">
                From crisp morning greens, seasonal orchard fruits, and hand-picked dry fruits to chilled A2 dairy and fresh cuts — packed by people who check every basket before it leaves our hub.
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-2">
                <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.96 }}>
                  <Link
                    to="/products"
                    className="inline-flex items-center gap-2 px-7 py-3.5 rounded-full bg-citrus-400 text-forest-950 font-bold text-sm hover:bg-citrus-500 transition shadow-xl shadow-citrus-400/15"
                  >
                    Shop Today’s Harvest
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </motion.div>
                <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.97 }}>
                  <Link
                    to="/products?category=fruits"
                    className="inline-flex items-center gap-2 px-6 py-3.5 rounded-full border border-sage-300/35 bg-forest-900/65 backdrop-blur-sm text-cream-50 font-semibold text-sm hover:bg-forest-800 transition"
                  >
                    Explore Fresh Fruits
                  </Link>
                </motion.div>
              </div>

              <div className="grid grid-cols-3 gap-4 pt-6 border-t border-forest-800/90 max-w-lg">
                <div>
                  <p className="text-xl sm:text-2xl font-bold text-citrus-400">6 Aisles</p>
                  <p className="text-xs text-sage-200 mt-0.5">Greens to dry fruits</p>
                </div>
                <div>
                  <p className="text-xl sm:text-2xl font-bold text-cream-50">0–4°C</p>
                  <p className="text-xs text-sage-200 mt-0.5">Dairy & meat cold pack</p>
                </div>
                <div>
                  <p className="text-xl sm:text-2xl font-bold text-cream-50">QR Safe</p>
                  <p className="text-xs text-sage-200 mt-0.5">Verified doorstep drop</p>
                </div>
              </div>
            </motion.div>

            {/* Layered Floating Collage */}
            <motion.div
              style={{ y: collageY }}
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.75, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
              className="lg:col-span-5 relative hidden sm:block"
            >
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-4">
                  <div className="animate-verdora-float rounded-[1.8rem] overflow-hidden shadow-2xl border border-white/15 bg-forest-900">
                    <img
                      src="https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=700&q=80"
                      alt="Fresh organic vegetables"
                      className="h-56 w-full object-cover"
                    />
                  </div>
                  <motion.div
                    whileHover={{ y: -3 }}
                    className="p-4 rounded-2xl bg-forest-900/90 border border-sage-400/25 backdrop-blur-md shadow-lg"
                  >
                    <div className="flex items-center gap-2 text-citrus-400">
                      <Leaf className="w-3.5 h-3.5" />
                      <p className="text-[11px] font-bold uppercase tracking-wider">Fresh Dispatch</p>
                    </div>
                    <p className="text-sm font-medium text-cream-50 mt-1.5 leading-snug">
                      Live stock checked before every Hyderabad order is accepted.
                    </p>
                  </motion.div>
                </div>

                <div className="space-y-4 pt-9">
                  <motion.div
                    whileHover={{ y: -3 }}
                    className="p-4 rounded-2xl bg-cream-50 text-forest-950 shadow-2xl"
                  >
                    <p className="text-[11px] font-bold uppercase tracking-wider text-forest-700">New Aisles Live</p>
                    <p className="text-sm font-bold mt-1 leading-snug">
                      Seasonal Fruits & Premium Dry Fruits — ₹ priced for India.
                    </p>
                  </motion.div>
                  <div className="animate-verdora-float-delayed rounded-[1.8rem] overflow-hidden shadow-2xl border border-white/15 bg-forest-900">
                    <img
                      src="https://images.unsplash.com/photo-1619566636858-adf3ef46400b?auto=format&fit=crop&w=700&q=80"
                      alt="Fresh orchard fruits"
                      className="h-56 w-full object-cover"
                    />
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Subtle Commitments Marquee Ribbon */}
      <div className="bg-forest-900 text-cream-50 border-y border-forest-800 overflow-hidden py-3">
        <div className="animate-verdora-marquee gap-10">
          {[...MARQUEE_ITEMS, ...MARQUEE_ITEMS].map((item, idx) => (
            <span
              key={`${item}-${idx}`}
              className="inline-flex items-center gap-3 text-xs font-medium tracking-wide text-sage-100 whitespace-nowrap"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-citrus-400" />
              {item}
            </span>
          ))}
        </div>
      </div>

      {/* Trust Strip */}
      <section className="warm-paper border-b border-forest-900/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7 grid grid-cols-1 sm:grid-cols-3 gap-6">
          <motion.div
            whileHover={{ y: -2 }}
            className="flex items-center gap-3.5 p-3 rounded-2xl bg-white/75 border border-forest-900/8 soft-card-shadow"
          >
            <div className="w-11 h-11 rounded-2xl bg-forest-900 text-citrus-400 flex items-center justify-center shrink-0">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-forest-950">Plain-sight delivery fee</p>
              <p className="text-xs text-charcoal-700">₹40 flat • Free on orders ₹699+</p>
            </div>
          </motion.div>

          <motion.div
            whileHover={{ y: -2 }}
            className="flex items-center gap-3.5 p-3 rounded-2xl bg-white/75 border border-forest-900/8 soft-card-shadow"
          >
            <div className="w-11 h-11 rounded-2xl bg-forest-900 text-citrus-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-forest-950">Safe payments & GST invoice</p>
              <p className="text-xs text-charcoal-700">COD & Razorpay (Test Mode) with QR receipt</p>
            </div>
          </motion.div>

          <motion.div
            whileHover={{ y: -2 }}
            className="flex items-center gap-3.5 p-3 rounded-2xl bg-white/75 border border-forest-900/8 soft-card-shadow"
          >
            <div className="w-11 h-11 rounded-2xl bg-forest-900 text-citrus-400 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-forest-950">Exact IST timeline tracking</p>
              <p className="text-xs text-charcoal-700">Follow every step down to the second</p>
            </div>
          </motion.div>
        </div>
      </section>

      {/* 2. Shop by Category — All 6 Aisles Symmetrical */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div>
            <span className="text-xs font-bold uppercase tracking-[0.2em] text-forest-700">Six Fresh Aisles</span>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-forest-950 mt-1">
              Shop by Category
            </h2>
            <p className="text-sm text-charcoal-700 mt-1.5 max-w-lg">
              Every aisle pulls directly from live Jubilee Hills Hub inventory — no ghost listings.
            </p>
          </div>
          <Link
            to="/products"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-cream-100 hover:bg-forest-100 border border-forest-900/10 text-sm font-semibold text-forest-900 transition self-start sm:self-auto"
          >
            Browse full market <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {categories.map((cat) => (
            <motion.div
              key={cat.id}
              whileHover={{ y: -5 }}
              transition={{ type: 'spring', stiffness: 320, damping: 24 }}
            >
              <Link
                to={`/products?category=${cat.slug}`}
                className="group relative block rounded-[1.8rem] overflow-hidden aspect-[16/10] soft-card-shadow hover:editorial-shadow transition-shadow duration-300"
              >
                <img
                  src={cat.image_url}
                  alt={cat.name}
                  loading="lazy"
                  className="w-full h-full object-cover group-hover:scale-108 transition-transform duration-700 ease-out"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-forest-950/90 via-forest-950/35 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6 text-cream-50 flex items-end justify-between gap-3">
                  <div>
                    <h3 className="font-display text-2xl font-bold leading-tight">{cat.name}</h3>
                    <p className="text-xs text-sage-100/90 line-clamp-2 mt-1 max-w-xs">{cat.description}</p>
                  </div>
                  <span className="w-9 h-9 rounded-full bg-citrus-400 text-forest-950 flex items-center justify-center shrink-0 group-hover:translate-x-0.5 transition-transform">
                    <ArrowRight className="w-4 h-4" />
                  </span>
                </div>
              </Link>
            </motion.div>
          ))}
        </div>
      </section>

      {/* 3. How a Verdora Order Reaches Your Kitchen */}
      <section className="bg-cream-100/90 border-y border-forest-900/10 py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-xl mb-10">
            <span className="text-xs font-bold uppercase tracking-[0.2em] text-forest-700">How It Works</span>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-forest-950 mt-1">
              From morning crate to your doorstep
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {JOURNEY_STEPS.map((item) => {
              const Icon = item.icon;
              return (
                <motion.div
                  key={item.step}
                  whileHover={{ y: -4 }}
                  transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                  className="p-6 rounded-[1.7rem] bg-white border border-forest-900/10 soft-card-shadow flex flex-col gap-4"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-12 h-12 rounded-2xl bg-forest-900 text-citrus-400 flex items-center justify-center">
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="font-display text-3xl font-bold text-forest-900/15">{item.step}</span>
                  </div>
                  <div>
                    <h3 className="font-display text-xl font-bold text-forest-950">{item.title}</h3>
                    <p className="text-sm text-charcoal-700 leading-relaxed mt-2">{item.desc}</p>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. Featured Products */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="flex items-end justify-between mb-8">
          <div>
            <span className="text-xs font-bold uppercase tracking-[0.2em] text-forest-700">Picked This Morning</span>
            <h2 className="font-display text-3xl font-bold text-forest-950 mt-1">Featured Harvest</h2>
          </div>
          <Link to="/products?sort=featured" className="text-sm font-semibold text-forest-800 hover:underline inline-flex items-center gap-1">
            View all <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-80 rounded-3xl bg-cream-200 animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {featured.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        )}
      </section>

      {/* 5. Active Storefront Coupons */}
      {offersData?.items && offersData.items.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="rounded-[2rem] bg-forest-900 text-cream-50 p-7 sm:p-10 md:p-12 relative overflow-hidden shadow-xl">
            <div className="absolute -right-16 -top-16 w-64 h-64 rounded-full bg-citrus-400/10 blur-3xl pointer-events-none" />
            <div className="relative z-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8">
              <div className="space-y-3 max-w-xl">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-citrus-400 text-forest-950 text-xs font-bold">
                  <Tag className="w-3.5 h-3.5" /> Active Coupon Codes
                </span>
                <h2 className="font-display text-3xl sm:text-4xl font-bold leading-tight">
                  Tap to copy, save cleanly at checkout
                </h2>
                <p className="text-sm text-sage-200 leading-relaxed">
                  Every discount is checked on the server against minimum order value and expiry — no fake scratch cards or surprise exclusions.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 w-full lg:w-auto">
                {offersData.items.slice(0, 3).map((c) => (
                  <motion.button
                    key={c.id}
                    type="button"
                    whileHover={{ y: -3 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={() => handleCopyCoupon(c.code)}
                    className="text-left p-4 rounded-2xl bg-forest-800/85 hover:bg-forest-800 border border-sage-400/25 transition"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-mono text-sm font-bold text-citrus-400">{c.code}</p>
                      {copiedCode === c.code ? (
                        <Check className="w-3.5 h-3.5 text-emerald-300" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-sage-300" />
                      )}
                    </div>
                    <p className="text-xs font-semibold text-white mt-1.5">{c.title}</p>
                    <p className="text-[11px] text-sage-200 mt-1">Min order ₹{c.min_order_amount}</p>
                  </motion.button>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 6. Trending Now */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="flex items-end justify-between mb-8">
          <div>
            <span className="text-xs font-bold uppercase tracking-[0.2em] text-forest-700">Everyday Favorites</span>
            <h2 className="font-display text-3xl font-bold text-forest-950 mt-1">Trending in Hyderabad</h2>
          </div>
          <Link to="/products" className="text-sm font-semibold text-forest-800 hover:underline inline-flex items-center gap-1">
            Explore more <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {trending.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      </section>

      {/* 7. Seasonal Collections */}
      {seasonal.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
          <div className="flex items-end justify-between mb-8">
            <div>
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.2em] text-forest-700">
                <Sparkles className="w-3.5 h-3.5 text-citrus-600" /> In Season Now
              </span>
              <h2 className="font-display text-3xl font-bold text-forest-950 mt-1">Seasonal Collections</h2>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {seasonal.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}

      {/* Recently Viewed */}
      {recentlyViewed.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
          <h2 className="font-display text-2xl font-bold text-forest-950 mb-6">Recently Viewed</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {recentlyViewed.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}

      {/* 8. Human Promise & Interactive FAQ */}
      <section className="warm-paper border-t border-forest-900/10 py-16 mt-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          <div className="lg:col-span-5 space-y-5">
            <span className="text-xs font-bold uppercase tracking-[0.2em] text-forest-700">Built For Trust</span>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-forest-950 leading-tight">
              One local hub. Real people checking your basket.
            </h2>
            <p className="text-sm sm:text-base text-charcoal-700 leading-relaxed">
              We don’t hide behind fake countdown timers or inflated MRP tags. When you order from RealOne Grocery, you see our actual live stock, exact INR totals, IST timestamps on every status change, and a real QR code that protects your doorstep handover.
            </p>

            <div className="p-5 rounded-3xl bg-white border border-forest-900/10 soft-card-shadow space-y-3">
              <div className="flex items-center gap-2.5 text-forest-950">
                <div className="w-9 h-9 rounded-xl bg-forest-100 text-forest-900 flex items-center justify-center">
                  <MessageCircle className="w-4 h-4" />
                </div>
                <div>
                  <p className="font-bold text-sm">Have a question about an item?</p>
                  <p className="text-xs text-charcoal-700">Ask the Grocery Assistant in the bottom corner anytime.</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-3 pt-1">
                <Link
                  to="/contact"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-forest-900 text-cream-50 text-xs font-semibold hover:bg-forest-800 transition"
                >
                  Contact Support <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link
                  to="/about"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-cream-100 text-forest-950 text-xs font-semibold hover:bg-cream-200 transition"
                >
                  Read Our Story
                </Link>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <h3 className="font-display text-2xl font-bold text-forest-950 flex items-center gap-2">
              <HelpCircle className="w-5 h-5 text-forest-700" /> Common Questions
            </h3>
            <div className="space-y-3">
              {FAQS.map((f, idx) => (
                <FaqItem
                  key={f.q}
                  item={f}
                  isOpen={openFaq === idx}
                  onToggle={() => setOpenFaq(openFaq === idx ? -1 : idx)}
                />
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
