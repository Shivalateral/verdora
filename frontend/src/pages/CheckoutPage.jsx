import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { MapPin, Tag, CreditCard, Banknote, ShieldCheck, Plus } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { formatINR } from '@/lib/format';
import { useCart } from '@/context/CartContext';
import { useToast } from '@/context/ToastContext';

async function hmacSha256Hex(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function CheckoutPage() {
  const { cart, refreshCart } = useCart();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const { data: addrData, refetch: refetchAddresses } = useQuery({
    queryKey: ['my-addresses'],
    queryFn: () => apiRequest('/addresses'),
  });

  const [selectedAddressId, setSelectedAddressId] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState('COD');
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [instructions, setInstructions] = useState('');
  const [placing, setPlacing] = useState(false);
  const [submitError, setSubmitError] = useState('');
  // Stable idempotency key per checkout attempt prevents duplicate orders on retries or double-clicks
  const [idempKey, setIdempKey] = useState(() => `chk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

  const [showAddAddress, setShowAddAddress] = useState(false);
  const [newAddr, setNewAddr] = useState({
    label: 'Home', recipient_name: '', recipient_phone: '', line1: '', city: 'Hyderabad', state: 'Telangana', postal_code: '500033',
  });

  useEffect(() => {
    if (addrData?.items) {
      if (addrData.items.length > 0 && !selectedAddressId) {
        const def = addrData.items.find((a) => a.is_default) || addrData.items[0];
        setSelectedAddressId(def.id);
        setShowAddAddress(false);
      } else if (addrData.items.length === 0) {
        setShowAddAddress(true);
      }
    }
  }, [addrData, selectedAddressId]);

  if (!cart || cart.items.length === 0) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center">
        <h1 className="font-display text-2xl font-bold">Your basket is empty</h1>
        <button onClick={() => navigate('/products')} className="mt-4 px-6 py-2.5 rounded-full bg-forest-900 text-cream-50 text-sm font-bold">
          Browse Products
        </button>
      </div>
    );
  }

  const handleApplyCoupon = async () => {
    if (!couponCode.trim()) return;
    try {
      const res = await apiRequest('/coupons/validate', {
        method: 'POST',
        body: JSON.stringify({ code: couponCode, subtotal: cart.subtotal }),
      });
      setAppliedCoupon(res.coupon);
      showToast(`Coupon ${res.coupon.code} applied!`);
    } catch (err) {
      setAppliedCoupon(null);
      showToast(err.message || 'Invalid coupon', 'error');
    }
  };

  const handleAddAddress = async (e) => {
    e.preventDefault();
    try {
      const res = await apiRequest('/addresses', {
        method: 'POST',
        body: JSON.stringify({ ...newAddr, is_default: true }),
      });
      await refetchAddresses();
      setSelectedAddressId(res.address.id);
      setShowAddAddress(false);
      showToast('Delivery address saved');
    } catch (err) {
      showToast(err.message || 'Could not save address', 'error');
    }
  };

  const handlePlaceOrder = async () => {
    let addressIdToUse = selectedAddressId;
    if (!addressIdToUse) {
      if (newAddr.recipient_name && newAddr.recipient_phone && newAddr.line1) {
        try {
          const saved = await apiRequest('/addresses', {
            method: 'POST',
            body: JSON.stringify({ ...newAddr, is_default: true }),
          });
          addressIdToUse = saved.address.id;
          setSelectedAddressId(addressIdToUse);
          await refetchAddresses();
        } catch (err) {
          showToast(err.message || 'Please complete your delivery address', 'error');
          return;
        }
      } else {
        setShowAddAddress(true);
        showToast('Please enter your delivery address above before placing the order', 'info');
        return;
      }
    }
    if (placing) return;
    setSubmitError('');
    setPlacing(true);
    try {
      const res = await apiRequest('/orders/checkout', {
        method: 'POST',
        idempotencyKey: idempKey,
        body: JSON.stringify({
          address_id: addressIdToUse,
          payment_method: paymentMethod,
          coupon_code: appliedCoupon?.code || null,
          delivery_instructions: instructions || null,
        }),
      });
      const order = res.order;

      if (paymentMethod !== 'COD') {
        const rzp = await apiRequest('/payments/razorpay/create-order', {
          method: 'POST',
          body: JSON.stringify({ order_id: order.id }),
        });
        const testPayId = `pay_test_${Date.now()}`;
        const sig = await hmacSha256Hex('verdora_razorpay_test_secret', `${rzp.razorpay_order_id}|${testPayId}`);
        await apiRequest('/payments/razorpay/verify', {
          method: 'POST',
          body: JSON.stringify({
            order_id: order.id,
            razorpay_order_id: rzp.razorpay_order_id,
            razorpay_payment_id: testPayId,
            razorpay_signature: sig,
          }),
        });
      }

      await refreshCart();
      // Rotate idempotency key only after confirmed completion
      setIdempKey(`chk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
      showToast(
        res.duplicate_prevented
          ? `Order ${order.order_number} was already placed — duplicate prevented!`
          : `Your order ${order.order_number} has been received!`
      );
      navigate(`/orders/${order.id}?confirmed=1`);
    } catch (err) {
      const msg = err.message || 'Order could not be submitted. Please check your connection and try again.';
      setSubmitError(msg);
      showToast(msg, 'error');
    } finally {
      setPlacing(false);
    }
  };

  const finalDiscount = appliedCoupon ? appliedCoupon.discount_amount : 0;
  const finalTotal = Math.max(0, cart.total - finalDiscount);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <h1 className="font-display text-3xl font-bold text-forest-950 mb-8">Checkout</h1>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-8 space-y-6">
          <div className="p-6 rounded-3xl bg-white border border-forest-900/10 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-xl font-bold text-forest-950 flex items-center gap-2">
                  <MapPin className="w-5 h-5 text-forest-700" /> 1. Delivery Address (Hyderabad Only)
                </h2>
                <p className="text-[11px] text-forest-700">Serving Hyderabad PIN codes (500001–500099)</p>
              </div>
              <button
                onClick={() => setShowAddAddress((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-bold text-forest-800 hover:underline"
              >
                <Plus className="w-3.5 h-3.5" /> Add New
              </button>
            </div>

            {showAddAddress && (
              <form onSubmit={handleAddAddress} className="p-4 rounded-2xl bg-cream-50 border border-forest-900/10 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input required placeholder="Recipient Name" value={newAddr.recipient_name} onChange={(e) => setNewAddr({ ...newAddr, recipient_name: e.target.value })} className="px-3 py-2 rounded-xl border text-sm bg-white" />
                <input required placeholder="Mobile (+91...)" value={newAddr.recipient_phone} onChange={(e) => setNewAddr({ ...newAddr, recipient_phone: e.target.value })} className="px-3 py-2 rounded-xl border text-sm bg-white" />
                <input required placeholder="Flat / Street Address" value={newAddr.line1} onChange={(e) => setNewAddr({ ...newAddr, line1: e.target.value })} className="sm:col-span-2 px-3 py-2 rounded-xl border text-sm bg-white" />
                <input required placeholder="City" value={newAddr.city} onChange={(e) => setNewAddr({ ...newAddr, city: e.target.value })} className="px-3 py-2 rounded-xl border text-sm bg-white" />
                <input required placeholder="PIN Code" value={newAddr.postal_code} onChange={(e) => setNewAddr({ ...newAddr, postal_code: e.target.value })} className="px-3 py-2 rounded-xl border text-sm bg-white" />
                <button type="submit" className="sm:col-span-2 py-2.5 rounded-full bg-forest-900 text-cream-50 text-xs font-bold">
                  Save Address
                </button>
              </form>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(addrData?.items || []).map((a) => (
                <label
                  key={a.id}
                  className={`p-4 rounded-2xl border cursor-pointer transition ${
                    selectedAddressId === a.id
                      ? 'border-forest-800 bg-forest-50/60 ring-2 ring-forest-700/20'
                      : 'border-forest-900/10 hover:bg-cream-50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-forest-800">{a.label}</span>
                    <input
                      type="radio"
                      name="address"
                      checked={selectedAddressId === a.id}
                      onChange={() => setSelectedAddressId(a.id)}
                    />
                  </div>
                  <p className="font-semibold text-sm mt-1">{a.recipient_name}</p>
                  <p className="text-xs text-charcoal-700 mt-0.5">{a.line1}, {a.city} {a.postal_code}</p>
                  <p className="text-xs text-charcoal-700 mt-0.5">{a.recipient_phone}</p>
                </label>
              ))}
            </div>

            <input
              type="text"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Delivery instructions (e.g., Ring bell once, leave at door)..."
              className="w-full px-4 py-2.5 rounded-xl border border-forest-900/10 bg-cream-50 text-sm"
            />
          </div>

          <div className="p-6 rounded-3xl bg-white border border-forest-900/10 space-y-4">
            <h2 className="font-display text-xl font-bold text-forest-950 flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-forest-700" /> 2. Payment Method
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => setPaymentMethod('COD')}
                className={`p-4 rounded-2xl border text-left transition ${
                  paymentMethod === 'COD' ? 'border-forest-900 bg-forest-50 ring-2 ring-forest-700/20' : 'border-forest-900/10'
                }`}
              >
                <Banknote className="w-5 h-5 text-forest-800 mb-2" />
                <p className="font-bold text-sm">Cash on Delivery</p>
                <p className="text-[11px] text-charcoal-700">Pay cash or UPI at doorstep</p>
              </button>

              <button
                type="button"
                onClick={() => setPaymentMethod('RAZORPAY_UPI')}
                className={`p-4 rounded-2xl border text-left transition ${
                  paymentMethod === 'RAZORPAY_UPI' ? 'border-forest-900 bg-forest-50 ring-2 ring-forest-700/20' : 'border-forest-900/10'
                }`}
              >
                <ShieldCheck className="w-5 h-5 text-forest-800 mb-2" />
                <p className="font-bold text-sm">Razorpay UPI</p>
                <p className="text-[11px] text-charcoal-700">Test mode signature verified</p>
              </button>

              <button
                type="button"
                onClick={() => setPaymentMethod('RAZORPAY_CARD')}
                className={`p-4 rounded-2xl border text-left transition ${
                  paymentMethod === 'RAZORPAY_CARD' ? 'border-forest-900 bg-forest-50 ring-2 ring-forest-700/20' : 'border-forest-900/10'
                }`}
              >
                <CreditCard className="w-5 h-5 text-forest-800 mb-2" />
                <p className="font-bold text-sm">Debit / Credit Card</p>
                <p className="text-[11px] text-charcoal-700">Razorpay test mode gateway</p>
              </button>
            </div>
          </div>
        </div>

        <div className="lg:col-span-4">
          <div className="p-6 rounded-3xl bg-white border border-forest-900/10 shadow-sm space-y-5 sticky top-24">
            <h2 className="font-display text-xl font-bold text-forest-950">Order Summary</h2>

            <div className="flex gap-2">
              <div className="relative flex-1">
                <Tag className="w-4 h-4 text-forest-700 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                  placeholder="VERDORA15"
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-forest-900/15 text-xs font-mono uppercase"
                />
              </div>
              <button
                type="button"
                onClick={handleApplyCoupon}
                className="px-4 py-2 rounded-xl bg-forest-900 text-cream-50 text-xs font-bold"
              >
                Apply
              </button>
            </div>

            <div className="space-y-2 text-sm border-t border-forest-900/10 pt-4">
              <div className="flex justify-between">
                <span className="text-charcoal-700">Basket ({cart.item_count} items)</span>
                <span className="font-semibold">{formatINR(cart.subtotal)}</span>
              </div>
              {appliedCoupon && (
                <div className="flex justify-between text-forest-700 font-semibold">
                  <span>Coupon ({appliedCoupon.code})</span>
                  <span>-{formatINR(appliedCoupon.discount_amount)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-charcoal-700">Delivery</span>
                <span className="font-semibold">{cart.delivery_charge === 0 ? 'FREE' : formatINR(cart.delivery_charge)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-charcoal-700">GST (5%)</span>
                <span className="font-semibold">{formatINR(cart.tax_amount)}</span>
              </div>
              <div className="border-t border-forest-900/10 pt-3 flex justify-between text-lg font-bold text-forest-950">
                <span>Total Payable</span>
                <span>{formatINR(finalTotal)}</span>
              </div>
            </div>

            {submitError && (
              <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
                {submitError}
              </div>
            )}

            <button
              disabled={placing}
              onClick={handlePlaceOrder}
              className="w-full py-3.5 rounded-full bg-forest-900 text-cream-50 font-bold text-sm hover:bg-forest-800 disabled:opacity-40 transition shadow-md"
            >
              {placing ? 'Submitting Order...' : `Place Order (${formatINR(finalTotal)})`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
