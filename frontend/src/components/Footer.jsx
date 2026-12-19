import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Leaf, Mail, ArrowRight } from 'lucide-react';
import { useToast } from '@/context/ToastContext';

export function Footer() {
  const [email, setEmail] = useState('');
  const { showToast } = useToast();

  const handleSubscribe = (e) => {
    e.preventDefault();
    if (!email.trim()) return;
    showToast('Subscribed to RealOne Grocery harvest dispatches!');
    setEmail('');
  };

  return (
    <footer className="bg-forest-950 text-cream-100 mt-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10">
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-forest-800 flex items-center justify-center">
                <Leaf className="w-5 h-5 text-citrus-400" />
              </div>
              <span className="font-display text-xl font-bold text-cream-50">REALONE GROCERY</span>
            </div>
            <p className="text-sm text-sage-200 leading-relaxed">
              Thoughtfully sourced groceries for Hyderabad homes — packed at our Jubilee Hills hub with live stock checks, chilled zones, and QR-verified doorstep handover.
            </p>
            <p className="text-xs text-sage-300">
              Road No. 36, Jubilee Hills, Hyderabad 500033 • 06:00 AM – 11:00 PM IST
            </p>
          </div>

          <div>
            <h4 className="text-xs uppercase tracking-widest text-citrus-400 font-bold mb-4">Categories</h4>
            <ul className="space-y-2.5 text-sm text-sage-100">
              <li><Link to="/products?category=vegetables" className="hover:text-white transition">Fresh Vegetables</Link></li>
              <li><Link to="/products?category=fruits" className="hover:text-white transition">Fresh Fruits</Link></li>
              <li><Link to="/products?category=dry-fruits" className="hover:text-white transition">Dry Fruits & Nuts</Link></li>
              <li><Link to="/products?category=fresh-meat" className="hover:text-white transition">Antibiotic-Free Meat</Link></li>
              <li><Link to="/products?category=milk-and-dairy" className="hover:text-white transition">A2 Milk & Dairy</Link></li>
              <li><Link to="/products?category=groceries" className="hover:text-white transition">Artisanal Groceries</Link></li>
              <li><Link to="/offers" className="hover:text-white transition">Seasonal Offers</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs uppercase tracking-widest text-citrus-400 font-bold mb-4">Company & Policies</h4>
            <ul className="space-y-2.5 text-sm text-sage-100">
              <li><Link to="/about" className="hover:text-white transition">Our Farm Story</Link></li>
              <li><Link to="/contact" className="hover:text-white transition">Contact & Support</Link></li>
              <li><Link to="/privacy" className="hover:text-white transition">Privacy Policy</Link></li>
              <li><Link to="/terms" className="hover:text-white transition">Terms & Conditions</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs uppercase tracking-widest text-citrus-400 font-bold mb-4">Harvest Dispatch</h4>
            <p className="text-sm text-sage-200 mb-3">
              Receive weekly seasonal crop alerts and exclusive member coupons.
            </p>
            <form onSubmit={handleSubscribe} className="flex gap-2">
              <div className="relative flex-1">
                <Mail className="w-4 h-4 text-sage-300 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@domain.in"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-forest-900 border border-forest-700 text-sm text-white placeholder:text-sage-300 focus:outline-none focus:border-citrus-400"
                />
              </div>
              <button
                type="submit"
                className="px-3.5 py-2.5 rounded-xl bg-citrus-400 text-forest-950 font-semibold hover:bg-citrus-500 transition"
                aria-label="Subscribe"
              >
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>

        <div className="border-t border-forest-800 mt-12 pt-8 flex flex-col sm:flex-row justify-between items-center gap-4 text-xs text-sage-300">
          <p>© {new Date().getFullYear()} REALONE GROCERY. Prices in INR (₹).</p>
          <p>Timezone: Asia/Kolkata • Razorpay Test Mode & COD Supported</p>
        </div>
      </div>
    </footer>
  );
}
