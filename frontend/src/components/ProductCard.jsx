import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Minus, ShoppingBag, Sparkles, Heart, MapPin } from 'lucide-react';
import { formatINR } from '@/lib/format';
import { useCart } from '@/context/CartContext';
import { useWishlist } from '@/context/WishlistContext';

export function ProductCard({ product }) {
  const { cart, addToCart, updateQuantity } = useCart();
  const { isWishlisted, toggleWishlist } = useWishlist();
  const cartItem = cart?.items.find((i) => i.product_id === product.id);
  const wishlisted = isWishlisted(product.id);

  return (
    <motion.article
      layout
      whileHover={{ y: -6 }}
      transition={{ type: 'spring', stiffness: 320, damping: 24 }}
      className="group bg-white rounded-[1.6rem] border border-forest-900/10 overflow-hidden soft-card-shadow hover:editorial-shadow transition-shadow duration-300 flex flex-col"
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-cream-100">
        <Link to={`/products/${product.slug}`} className="block w-full h-full">
          <img
            src={product.primary_image || 'https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=800&q=80'}
            alt={product.name}
            loading="lazy"
            className="w-full h-full object-cover group-hover:scale-108 transition-transform duration-700 ease-out"
          />
        </Link>
        <div className="absolute inset-0 bg-gradient-to-t from-forest-950/20 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />

        <div className="absolute top-3 left-3 flex flex-wrap gap-1.5 pointer-events-none">
          {product.discount_percent > 0 && (
            <span className="px-2.5 py-1 rounded-full bg-citrus-400 text-forest-950 text-[11px] font-bold shadow-sm">
              {product.discount_percent}% OFF
            </span>
          )}
          {product.is_seasonal && (
            <span className="px-2.5 py-1 rounded-full bg-forest-900/90 text-cream-50 text-[11px] font-semibold inline-flex items-center gap-1 backdrop-blur-sm">
              <Sparkles className="w-3 h-3 text-citrus-400" /> In Season
            </span>
          )}
        </div>

        <motion.button
          whileTap={{ scale: 0.78 }}
          whileHover={{ scale: 1.08 }}
          onClick={() => toggleWishlist(product.id)}
          className="absolute top-3 right-3 w-9 h-9 rounded-full bg-white/92 backdrop-blur-sm hover:bg-white flex items-center justify-center shadow-sm transition-colors"
          aria-label={wishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
        >
          <motion.span
            key={wishlisted ? 'liked' : 'unliked'}
            initial={{ scale: 0.6 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 520, damping: 16 }}
          >
            <Heart className={`w-4 h-4 transition-colors ${wishlisted ? 'fill-rose-500 text-rose-500' : 'text-charcoal-700'}`} />
          </motion.span>
        </motion.button>

        {product.origin && product.in_stock && (
          <div className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-full bg-forest-950/70 backdrop-blur-sm text-cream-50 text-[10px] font-medium inline-flex items-center gap-1 opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-300 pointer-events-none">
            <MapPin className="w-3 h-3 text-citrus-400" />
            <span className="max-w-[160px] truncate">{product.origin}</span>
          </div>
        )}

        {!product.in_stock && (
          <div className="absolute inset-0 bg-charcoal-950/55 backdrop-blur-[2px] flex items-center justify-center pointer-events-none">
            <span className="px-3.5 py-1.5 rounded-full bg-white text-charcoal-900 text-xs font-bold shadow">
              Sold Out Today
            </span>
          </div>
        )}
      </div>

      <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3">
        <div>
          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-forest-600 mb-1.5">
            <span className="truncate">{product.category_name || 'Fresh'}</span>
            <span className="px-2 py-0.5 rounded-full bg-cream-100 text-forest-800 normal-case font-semibold text-[10px] shrink-0">
              {product.unit}
            </span>
          </div>
          <Link to={`/products/${product.slug}`} className="font-semibold text-charcoal-900 group-hover:text-forest-800 transition-colors line-clamp-1 text-base">
            {product.name}
          </Link>
          <p className="text-xs text-charcoal-700/80 line-clamp-2 mt-1 leading-relaxed">
            {product.short_description || product.origin}
          </p>
        </div>

        <div className="pt-3 border-t border-forest-900/6 flex items-center justify-between gap-2">
          <div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-lg font-bold text-forest-950 tracking-tight">{formatINR(product.effective_price)}</span>
              {product.discount_price && product.discount_price < product.price && (
                <span className="text-xs text-charcoal-700/55 line-through">{formatINR(product.price)}</span>
              )}
            </div>
            {product.low_stock && product.in_stock && (
              <span className="text-[11px] font-medium text-amber-700">{product.available_stock} left in stock</span>
            )}
          </div>

          <AnimatePresence mode="wait" initial={false}>
            {cartItem ? (
              <motion.div
                key="stepper"
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.85 }}
                transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                className="inline-flex items-center gap-1.5 bg-forest-900 text-cream-50 rounded-full px-1.5 py-1 shadow-sm"
              >
                <motion.button
                  whileTap={{ scale: 0.82 }}
                  onClick={() => updateQuantity(product.id, cartItem.quantity - 1)}
                  className="w-6 h-6 rounded-full hover:bg-forest-700 flex items-center justify-center transition-colors"
                  aria-label="Decrease quantity"
                >
                  <Minus className="w-3.5 h-3.5" />
                </motion.button>
                <motion.span
                  key={cartItem.quantity}
                  initial={{ scale: 0.7 }}
                  animate={{ scale: 1 }}
                  className="text-xs font-bold min-w-[18px] text-center"
                >
                  {cartItem.quantity}
                </motion.span>
                <motion.button
                  whileTap={{ scale: 0.82 }}
                  onClick={() => updateQuantity(product.id, cartItem.quantity + 1)}
                  className="w-6 h-6 rounded-full hover:bg-forest-700 flex items-center justify-center transition-colors"
                  aria-label="Increase quantity"
                >
                  <Plus className="w-3.5 h-3.5" />
                </motion.button>
              </motion.div>
            ) : (
              <motion.button
                key="add"
                initial={{ opacity: 0, scale: 0.88 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.88 }}
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.93 }}
                transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                disabled={!product.in_stock}
                onClick={() => addToCart(product.id, 1)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-forest-900 text-cream-50 text-xs font-semibold hover:bg-forest-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-sm"
              >
                <ShoppingBag className="w-3.5 h-3.5 text-citrus-400" />
                Add
              </motion.button>
            )}
          </AnimatePresence>
        </div>
      </div>
    </motion.article>
  );
}
