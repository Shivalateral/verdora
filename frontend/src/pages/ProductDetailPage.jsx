import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, MapPin, ShieldCheck, ShoppingBag, Star, CheckCircle2, Heart } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { formatINR, formatDateTimeIST } from '@/lib/format';
import { useCart } from '@/context/CartContext';
import { useWishlist } from '@/context/WishlistContext';
import { ProductCard } from '@/components/ProductCard';

export function ProductDetailPage() {
  const { slug } = useParams();
  const { addToCart } = useCart();
  const { isWishlisted, toggleWishlist } = useWishlist();
  const [qty, setQty] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ['product-detail', slug],
    queryFn: () => apiRequest(`/products/${slug}`),
  });

  const product = data?.product;

  useEffect(() => {
    if (product?.id) {
      try {
        const prev = JSON.parse(localStorage.getItem('verdora_recently_viewed') || '[]');
        const next = [product.id, ...prev.filter((id) => id !== product.id)].slice(0, 8);
        localStorage.setItem('verdora_recently_viewed', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
    }
  }, [product?.id]);

  if (isLoading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-12">
        <div className="h-96 rounded-3xl bg-cream-200 animate-pulse" />
      </div>
    );
  }

  if (!product) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center">
        <h1 className="font-display text-3xl font-bold">Product Not Found</h1>
        <Link to="/products" className="mt-4 inline-block text-forest-800 font-semibold underline">
          Return to catalogue
        </Link>
      </div>
    );
  }

  const wishlisted = isWishlisted(product.id);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <Link to="/products" className="inline-flex items-center gap-1.5 text-sm font-semibold text-forest-800 hover:underline mb-6">
        <ArrowLeft className="w-4 h-4" /> Back to Market
      </Link>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-6">
          <div className="aspect-[4/3] rounded-3xl overflow-hidden bg-white border border-forest-900/10 shadow-md">
            <img
              src={product.primary_image || ''}
              alt={product.name}
              className="w-full h-full object-cover"
            />
          </div>
        </div>

        <div className="lg:col-span-6 space-y-6">
          <div>
            <div className="flex items-center gap-3 text-xs font-bold uppercase tracking-widest text-forest-700">
              <span>{product.category_name}</span>
              <span>•</span>
              <span>SKU: {product.sku}</span>
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-forest-950 mt-2">{product.name}</h1>
            <div className="flex items-center gap-3 mt-3">
              {data.rating_summary.count > 0 && (
                <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-citrus-400/25 text-forest-950 text-xs font-bold">
                  <Star className="w-3.5 h-3.5 fill-citrus-500 text-citrus-500" />
                  {data.rating_summary.average} ({data.rating_summary.count} verified reviews)
                </div>
              )}
              {product.origin && (
                <span className="inline-flex items-center gap-1 text-xs text-charcoal-700 font-medium">
                  <MapPin className="w-3.5 h-3.5 text-forest-700" /> {product.origin}
                </span>
              )}
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-cream-100 border border-forest-900/10">
            <div className="flex items-baseline gap-3">
              <span className="text-3xl font-bold text-forest-950">{formatINR(product.effective_price)}</span>
              {product.discount_price && product.discount_price < product.price && (
                <span className="text-base text-charcoal-700/60 line-through">{formatINR(product.price)}</span>
              )}
              <span className="text-sm font-medium text-charcoal-700">/ {product.unit}</span>
            </div>
            <p className="text-xs font-semibold text-forest-700 mt-2">
              {product.in_stock ? `In Stock (${product.available_stock} units available)` : 'Currently Out of Stock'}
            </p>
          </div>

          <p className="text-charcoal-800 leading-relaxed">{product.description}</p>

          <div className="flex flex-wrap items-center gap-4">
            <div className="inline-flex items-center border border-forest-900/15 rounded-full bg-white px-2 py-1">
              <button onClick={() => setQty((q) => Math.max(1, q - 1))} className="px-3 py-1 font-bold">-</button>
              <span className="px-3 font-bold text-sm">{qty}</span>
              <button onClick={() => setQty((q) => Math.min(product.available_stock || 1, q + 1))} className="px-3 py-1 font-bold">+</button>
            </div>
            <button
              disabled={!product.in_stock}
              onClick={() => addToCart(product.id, qty)}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-full bg-forest-900 text-cream-50 font-bold text-sm hover:bg-forest-800 disabled:opacity-40 transition shadow-md"
            >
              <ShoppingBag className="w-4 h-4 text-citrus-400" />
              Add to Basket
            </button>
            <button
              onClick={() => toggleWishlist(product.id)}
              className="inline-flex items-center gap-1.5 px-4 py-3.5 rounded-full border border-forest-900/15 bg-white text-xs font-bold hover:bg-cream-100"
            >
              <Heart className={`w-4 h-4 ${wishlisted ? 'fill-red-500 text-red-500' : ''}`} />
              {wishlisted ? 'Saved' : 'Wishlist'}
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs text-charcoal-700 pt-2">
            <ShieldCheck className="w-4 h-4 text-forest-700" />
            <span>Quality checked & packed in food-grade insulated packaging • Standard delivery ₹40 (Free ₹699+)</span>
          </div>
        </div>
      </div>

      {/* Reviews */}
      <section className="mt-16 pt-10 border-t border-forest-900/10">
        <h2 className="font-display text-2xl font-bold text-forest-950 mb-6">Verified Customer Reviews</h2>
        {data.reviews.length === 0 ? (
          <p className="text-sm text-charcoal-700">No reviews yet. Be the first verified buyer to review this product.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.reviews.map((r) => (
              <div key={r.id} className="p-5 rounded-2xl bg-white border border-forest-900/10">
                <div className="flex items-center justify-between">
                  <div className="flex gap-1 text-citrus-500">
                    {Array.from({ length: r.rating }).map((_, i) => <Star key={i} className="w-4 h-4 fill-current" />)}
                  </div>
                  {r.is_verified_purchase && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-forest-700">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Verified Purchase
                    </span>
                  )}
                </div>
                {r.title && <p className="font-bold text-sm mt-2">{r.title}</p>}
                <p className="text-sm text-charcoal-700 mt-1">{r.comment}</p>
                <p className="text-[11px] text-charcoal-700/60 mt-2">{formatDateTimeIST(r.created_at)}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {data.related_products.length > 0 && (
        <section className="mt-16">
          <h2 className="font-display text-2xl font-bold text-forest-950 mb-6">Pairs Well With</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {data.related_products.map((rp) => (
              <ProductCard key={rp.id} product={rp} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
