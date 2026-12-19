import { Link, useNavigate } from 'react-router-dom';
import { Trash2, Plus, Minus, ShoppingBag, ArrowRight } from 'lucide-react';
import { useCart } from '@/context/CartContext';
import { useAuth } from '@/context/AuthContext';
import { formatINR } from '@/lib/format';

export function CartPage() {
  const { cart, loading, updateQuantity, removeItem } = useCart();
  const { user } = useAuth();
  const navigate = useNavigate();

  if (!user) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20 text-center space-y-4">
        <ShoppingBag className="w-12 h-12 text-forest-800 mx-auto" />
        <h1 className="font-display text-3xl font-bold text-forest-950">Your Verdora Basket</h1>
        <p className="text-sm text-charcoal-700">Sign in to view your saved basket and proceed to checkout.</p>
        <Link to="/login" className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-forest-900 text-cream-50 text-sm font-bold">
          Sign In to Continue
        </Link>
      </div>
    );
  }

  if (loading) {
    return <div className="max-w-5xl mx-auto px-4 py-12"><div className="h-64 rounded-3xl bg-cream-200 animate-pulse" /></div>;
  }

  if (!cart || cart.items.length === 0) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20 text-center space-y-4">
        <ShoppingBag className="w-12 h-12 text-forest-800 mx-auto" />
        <h1 className="font-display text-3xl font-bold text-forest-950">Your basket is empty</h1>
        <p className="text-sm text-charcoal-700">Discover farm-picked vegetables, fresh cuts, and A2 dairy.</p>
        <Link to="/products" className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-forest-900 text-cream-50 text-sm font-bold">
          Browse Fresh Market <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <h1 className="font-display text-3xl font-bold text-forest-950 mb-8">Shopping Basket ({cart.item_count} items)</h1>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-8 space-y-4">
          {cart.items.map((item) => (
            <div key={item.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-3xl bg-white border border-forest-900/10">
              <div className="flex items-center gap-4">
                <img
                  src={item.image_url || ''}
                  alt={item.product_name}
                  className="w-20 h-20 rounded-2xl object-cover bg-cream-100 shrink-0"
                />
                <div>
                  <Link to={`/products/${item.slug}`} className="font-bold text-forest-950 hover:underline">
                    {item.product_name}
                  </Link>
                  <p className="text-xs text-charcoal-700">{item.unit} • {formatINR(item.unit_price)} each</p>
                  {!item.stock_ok && (
                    <p className="text-xs font-semibold text-red-600 mt-1">Only {item.available_stock} left in stock</p>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-5">
                <div className="inline-flex items-center gap-2 bg-cream-100 rounded-full px-2.5 py-1 border border-forest-900/10">
                  <button
                    onClick={() => updateQuantity(item.product_id, item.quantity - 1)}
                    className="p-1 hover:text-forest-900"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-sm font-bold min-w-[20px] text-center">{item.quantity}</span>
                  <button
                    onClick={() => updateQuantity(item.product_id, item.quantity + 1)}
                    className="p-1 hover:text-forest-900"
                    aria-label="Increase quantity"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                <span className="font-bold text-forest-950 min-w-[80px] text-right">{formatINR(item.line_total)}</span>

                <button
                  onClick={() => removeItem(item.product_id)}
                  className="p-2 text-charcoal-700 hover:text-red-600 transition"
                  aria-label="Remove item"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="lg:col-span-4">
          <div className="p-6 rounded-3xl bg-white border border-forest-900/10 shadow-sm space-y-4 sticky top-24">
            <h2 className="font-display text-xl font-bold text-forest-950">Order Summary</h2>
            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-charcoal-700">Subtotal</span>
                <span className="font-semibold">{formatINR(cart.subtotal)}</span>
              </div>
              {cart.product_savings > 0 && (
                <div className="flex justify-between text-forest-700">
                  <span>Product Savings</span>
                  <span className="font-semibold">-{formatINR(cart.product_savings)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-charcoal-700">Delivery Charge</span>
                <span className="font-semibold">
                  {cart.delivery_charge === 0 ? <span className="text-forest-700">FREE</span> : formatINR(cart.delivery_charge)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-charcoal-700">Estimated GST (5%)</span>
                <span className="font-semibold">{formatINR(cart.tax_amount)}</span>
              </div>
              <div className="border-t border-forest-900/10 pt-3 flex justify-between text-base font-bold text-forest-950">
                <span>Payable Total</span>
                <span>{formatINR(cart.total)}</span>
              </div>
            </div>

            {cart.subtotal < cart.free_delivery_threshold && (
              <p className="text-xs text-forest-800 bg-forest-50 p-3 rounded-xl">
                Add {formatINR(cart.free_delivery_threshold - cart.subtotal)} more for FREE express delivery!
              </p>
            )}

            <button
              disabled={cart.has_stock_issue}
              onClick={() => navigate('/checkout')}
              className="w-full py-3.5 rounded-full bg-forest-900 text-cream-50 font-bold text-sm hover:bg-forest-800 disabled:opacity-40 transition flex items-center justify-center gap-2"
            >
              Proceed to Checkout <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
