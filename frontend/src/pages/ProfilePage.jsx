import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MapPin, User, CreditCard, MessageSquare, Heart } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useWishlist } from '@/context/WishlistContext';
import { ProductCard } from '@/components/ProductCard';
import { formatDateTimeIST, formatINR } from '@/lib/format';

const SUPPORT_CATEGORIES = [
  { value: 'ORDER_ISSUE', label: 'Order Issue' },
  { value: 'MISSING_PRODUCT', label: 'Missing Product' },
  { value: 'DAMAGED_PRODUCT', label: 'Damaged Product' },
  { value: 'PAYMENT_ISSUE', label: 'Payment Issue' },
  { value: 'REFUND_REQUEST', label: 'Refund Request' },
  { value: 'DELIVERY_ISSUE', label: 'Delivery Issue' },
  { value: 'ACCOUNT_ISSUE', label: 'Account Issue' },
  { value: 'GENERAL_ENQUIRY', label: 'General Enquiry' },
];

export function ProfilePage() {
  const { user, refreshUser, hasRole } = useAuth();
  const { showToast } = useToast();
  const { items: wishlistItems } = useWishlist();
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [mobile, setMobile] = useState(user?.mobile || '');

  const isCustomer = hasRole('CUSTOMER');

  const { data: addrData, refetch: refetchAddr } = useQuery({
    queryKey: ['my-addresses'],
    queryFn: () => apiRequest('/addresses'),
    enabled: isCustomer,
  });

  const { data: payData } = useQuery({
    queryKey: ['my-payments'],
    queryFn: () => apiRequest('/payments/my-history'),
    enabled: isCustomer,
  });

  const { data: compData, refetch: refetchComp } = useQuery({
    queryKey: ['my-complaints'],
    queryFn: () => apiRequest('/complaints'),
    enabled: isCustomer,
  });

  const [category, setCategory] = useState('GENERAL_ENQUIRY');
  const [subject, setSubject] = useState('');
  const [desc, setDesc] = useState('');

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ full_name: fullName, mobile: mobile || null }),
      });
      await refreshUser();
      showToast('Profile updated');
    } catch (err) {
      showToast(err.message || 'Update failed', 'error');
    }
  };

  const handleCreateTicket = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/complaints', {
        method: 'POST',
        body: JSON.stringify({ category, subject, description: desc }),
      });
      setSubject('');
      setDesc('');
      refetchComp();
      showToast('Support ticket submitted');
    } catch (err) {
      showToast(err.message || 'Failed to submit ticket', 'error');
    }
  };

  if (!user) return null;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <h1 className="font-display text-3xl font-bold text-forest-950">My Account</h1>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <form onSubmit={handleSaveProfile} className="p-6 rounded-3xl bg-white border border-forest-900/10 space-y-4">
          <h2 className="font-display text-xl font-bold flex items-center gap-2">
            <User className="w-5 h-5 text-forest-700" /> Personal Details
          </h2>
          <div>
            <label className="block text-xs font-bold text-charcoal-700 mb-1">Full Name</label>
            <input value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border text-sm" />
          </div>
          <div>
            <label className="block text-xs font-bold text-charcoal-700 mb-1">Email</label>
            <input disabled value={user.email} className="w-full px-3.5 py-2.5 rounded-xl border bg-cream-100 text-sm text-charcoal-700" />
          </div>
          <div>
            <label className="block text-xs font-bold text-charcoal-700 mb-1">Mobile</label>
            <input value={mobile} onChange={(e) => setMobile(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border text-sm" />
          </div>
          <button type="submit" className="px-6 py-2.5 rounded-full bg-forest-900 text-cream-50 text-xs font-bold">
            Save Changes
          </button>
        </form>

        {isCustomer && (
          <div className="p-6 rounded-3xl bg-white border border-forest-900/10 space-y-4">
            <h2 className="font-display text-xl font-bold flex items-center gap-2">
              <MapPin className="w-5 h-5 text-forest-700" /> Saved Addresses
            </h2>
            <div className="space-y-3">
              {(addrData?.items || []).map((a) => (
                <div key={a.id} className="p-3.5 rounded-2xl bg-cream-50 border border-forest-900/10 flex justify-between items-start">
                  <div>
                    <span className="text-xs font-bold text-forest-800">{a.label} {a.is_default ? '(Default)' : ''}</span>
                    <p className="text-sm font-semibold">{a.recipient_name}</p>
                    <p className="text-xs text-charcoal-700">{a.line1}, {a.city} {a.postal_code}</p>
                  </div>
                  <button
                    onClick={async () => {
                      await apiRequest(`/addresses/${a.id}`, { method: 'DELETE' });
                      refetchAddr();
                    }}
                    className="text-xs text-red-600 font-semibold"
                  >
                    Delete
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {isCustomer && wishlistItems.length > 0 && (
        <div className="space-y-4">
          <h2 className="font-display text-2xl font-bold flex items-center gap-2 text-forest-950">
            <Heart className="w-5 h-5 text-red-500 fill-red-500" /> My Wishlist ({wishlistItems.length})
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {wishlistItems.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </div>
      )}

      {isCustomer && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="p-6 rounded-3xl bg-white border border-forest-900/10 space-y-3">
            <h2 className="font-display text-xl font-bold flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-forest-700" /> Payment & Refund History
            </h2>
            {(payData?.payments || []).map((p) => (
              <div key={p.id} className="p-3 rounded-2xl bg-cream-50 flex justify-between text-xs">
                <div>
                  <p className="font-mono font-bold">{p.transaction_ref}</p>
                  <p className="text-charcoal-700">{p.payment_method} • {formatDateTimeIST(p.created_at)}</p>
                </div>
                <div className="text-right">
                  <p className="font-bold">{formatINR(p.amount)}</p>
                  <p className="text-forest-800 font-semibold">{p.status}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="p-6 rounded-3xl bg-white border border-forest-900/10 space-y-4">
            <h2 className="font-display text-xl font-bold flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-forest-700" /> Support & Complaints
            </h2>
            <form onSubmit={handleCreateTicket} className="space-y-2.5">
              <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full px-3.5 py-2 rounded-xl border text-sm bg-cream-50">
                {SUPPORT_CATEGORIES.map((sc) => (
                  <option key={sc.value} value={sc.value}>{sc.label}</option>
                ))}
              </select>
              <input required value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" className="w-full px-3.5 py-2 rounded-xl border text-sm" />
              <textarea required value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Describe your issue..." rows={2} className="w-full px-3.5 py-2 rounded-xl border text-sm" />
              <button type="submit" className="px-5 py-2 rounded-full bg-forest-900 text-cream-50 text-xs font-bold">Submit Ticket</button>
            </form>
            <div className="space-y-2">
              {(compData?.items || []).map((c) => (
                <div key={c.id} className="p-3 rounded-xl bg-cream-50 text-xs">
                  <div className="flex justify-between font-bold">
                    <span>{c.ticket_number}: {c.subject}</span>
                    <span className="text-forest-800">{c.status}</span>
                  </div>
                  <p className="text-[11px] text-charcoal-700 mt-0.5">{c.category}</p>
                  {c.resolution_notes && <p className="text-charcoal-700 mt-1">Resolution: {c.resolution_notes}</p>}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
