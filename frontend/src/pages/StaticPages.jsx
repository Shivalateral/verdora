import { useQuery } from '@tanstack/react-query';
import { Tag, Leaf, Mail, Phone, MapPin } from 'lucide-react';
import { apiRequest } from '@/lib/api';

export function OffersPage() {
  const { data } = useQuery({
    queryKey: ['offers'],
    queryFn: () => apiRequest('/coupons'),
  });

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <h1 className="font-display text-4xl font-bold text-forest-950 mb-3">Verdora Offers & Coupons</h1>
      <p className="text-charcoal-700 mb-8">Apply these verified codes at checkout for instant savings.</p>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {(data?.items || []).map((c) => (
          <div key={c.id} className="p-6 rounded-3xl bg-white border border-forest-900/10 shadow-sm flex flex-col justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-citrus-400 text-forest-950 font-mono text-xs font-bold">
                <Tag className="w-3.5 h-3.5" /> {c.code}
              </span>
              <h2 className="font-display text-xl font-bold text-forest-950 mt-3">{c.title}</h2>
              <p className="text-sm text-charcoal-700 mt-1">{c.description}</p>
            </div>
            <p className="text-xs font-semibold text-forest-700 pt-3 border-t border-forest-900/10">
              Min order ₹{c.min_order_amount} {c.first_order_only ? '• First order only' : ''}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AboutPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-6">
      <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-forest-100 text-forest-900 text-xs font-bold">
        <Leaf className="w-4 h-4" /> Our Botanical Story
      </div>
      <h1 className="font-display text-4xl font-bold text-forest-950">Cultivating Trust from Farm to Table</h1>
      <p className="text-charcoal-800 leading-relaxed">
        Verdora partners directly with hydroponic growers in Hosur, A2 dairy cooperatives in Kanakapura, and heirloom grain collectives across Karnataka and Uttarakhand. Every batch is cold-chain verified and delivered with transparent pricing.
      </p>
    </div>
  );
}

export function ContactPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-6">
      <h1 className="font-display text-4xl font-bold text-forest-950">Contact Verdora</h1>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
        <div className="p-6 rounded-3xl bg-white border border-forest-900/10 space-y-2">
          <Mail className="w-5 h-5 text-forest-800" />
          <p className="font-bold text-sm">Email</p>
          <p className="text-xs text-charcoal-700">care@verdora.in</p>
        </div>
        <div className="p-6 rounded-3xl bg-white border border-forest-900/10 space-y-2">
          <Phone className="w-5 h-5 text-forest-800" />
          <p className="font-bold text-sm">Phone</p>
          <p className="text-xs text-charcoal-700">+91 80 4123 9800</p>
        </div>
        <div className="p-6 rounded-3xl bg-white border border-forest-900/10 space-y-2">
          <MapPin className="w-5 h-5 text-forest-800" />
          <p className="font-bold text-sm">Hub</p>
          <p className="text-xs text-charcoal-700">100 Feet Road, Indiranagar, Bengaluru 560038</p>
        </div>
      </div>
    </div>
  );
}

export function PrivacyPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-4">
      <h1 className="font-display text-3xl font-bold text-forest-950">Privacy Policy</h1>
      <p className="text-sm text-charcoal-700 leading-relaxed">
        Verdora protects customer personal information with strict role-based access control, encrypted password hashing, and isolated customer data boundaries. We never store raw card credentials on our servers.
      </p>
    </div>
  );
}

export function TermsPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-4">
      <h1 className="font-display text-3xl font-bold text-forest-950">Terms & Conditions</h1>
      <p className="text-sm text-charcoal-700 leading-relaxed">
        All prices are listed in INR (₹) inclusive of applicable taxes as itemized at checkout. Orders may be cancelled prior to dispatch; refunds for eligible online payments are processed within 3–5 business days.
      </p>
    </div>
  );
}
