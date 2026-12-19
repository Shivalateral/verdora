import { useState, useEffect } from 'react';
import { Routes, Route, Navigate, Link, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Shield, LayoutDashboard, UserCheck, Package, Boxes, Truck, Headphones, LogOut,
  Leaf, Lock, Mail, ArrowRight, Sun, Moon, Menu, X, ExternalLink, Copy, Check,
  Smartphone, Activity, KeyRound, Crown, ClipboardList,
} from 'lucide-react';
import { apiRequest, setTokens } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { OwnerDashboardPage } from '@/pages/OwnerDashboardPage';
import {
  SuperAdminPortal,
  OperationsPortal,
  InventoryPortal,
  DeliveryManagerPortal,
  DeliveryPartnerPortal,
  SupportPortal,
} from '@/pages/StaffPortals';

const BUYER_PORTAL_URL = import.meta.env.VITE_BUYER_URL || 'http://localhost:5173';
const DELIVERY_PORTAL_URL = import.meta.env.VITE_DELIVERY_URL || 'http://127.0.0.1:5175';

const MEMBER_SECTIONS = [
  {
    group: 'Executive Access',
    icon: Crown,
    badge: 'Full Control',
    accent: 'text-citrus-400 bg-citrus-400/10 border-citrus-400/25',
    members: [
      { label: 'Store Owner', email: 'owner@verdora.in', role: 'OWNER', route: '/owner' },
      { label: 'Chief Super Admin', email: 'superadmin@verdora.in', role: 'SUPER_ADMIN', route: '/access' },
      { label: 'Platform Admin', email: 'admin@verdora.in', role: 'SUPER_ADMIN', route: '/access' },
    ],
  },
  {
    group: 'Operations & Fulfillment',
    icon: ClipboardList,
    badge: 'Daily Ops',
    accent: 'text-emerald-300 bg-emerald-400/10 border-emerald-400/25',
    members: [
      { label: 'Operations Manager', email: 'ops@verdora.in', role: 'OPERATIONS_MANAGER', route: '/operations' },
      { label: 'Inventory Manager', email: 'inventory@verdora.in', role: 'INVENTORY_MANAGER', route: '/inventory' },
      { label: 'Delivery Manager', email: 'deliverymgr@verdora.in', role: 'DELIVERY_MANAGER', route: '/delivery-manager' },
    ],
  },
  {
    group: 'Customer Care',
    icon: Headphones,
    badge: 'Support',
    accent: 'text-sky-300 bg-sky-400/10 border-sky-400/25',
    members: [
      { label: 'Support Staff', email: 'support@verdora.in', role: 'SUPPORT_STAFF', route: '/support' },
    ],
  },
];

function AdminLoginScreen({ darkMode, onToggleTheme }) {
  const { login, refreshUser } = useAuth();
  const { showToast } = useToast();
  const [mode, setMode] = useState('login'); // login | create_owner
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [ownerForm, setOwnerForm] = useState({
    full_name: '',
    email: '',
    mobile: '',
    password: '',
    provision_key: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const u = await login(identifier, password);
      if (u.roles.length === 1 && u.roles[0] === 'CUSTOMER') {
        showToast('Buyer accounts cannot access the Admin/Owner portal. Use the Buyer website.', 'error');
        return;
      }
      showToast(`Signed in to Command Center as ${u.full_name}`);
    } catch (err) {
      showToast(err.message || 'Login failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDirectLogin = async (email) => {
    setSubmitting(true);
    try {
      const u = await login(email, 'Verdora@123');
      showToast(`Signed in as ${u.full_name} (${u.roles.join(', ')})`);
    } catch (err) {
      showToast(err.message || 'Direct login failed — verify access is active in Owner Portal', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = (email) => {
    navigator.clipboard?.writeText(email).catch(() => {});
    setCopiedEmail(email);
    showToast(`Copied ${email}`);
    setTimeout(() => setCopiedEmail(''), 1800);
  };

  const handleCreateOwner = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiRequest('/admin/provision-owner', {
        method: 'POST',
        body: JSON.stringify({
          ...ownerForm,
          mobile: ownerForm.mobile.trim() || null,
        }),
      });
      setTokens(res.access_token, res.refresh_token);
      await refreshUser();
      showToast(`Store Owner account created for ${ownerForm.full_name}!`);
    } catch (err) {
      showToast(err.message || 'Owner provisioning failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-forest-950 via-[#0e2017] to-charcoal-950 text-cream-50 flex flex-col">
      {/* Top minimal bar */}
      <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-forest-800/80 border border-sage-400/20 flex items-center justify-center shadow-lg">
            <Leaf className="w-5 h-5 text-citrus-400" />
          </div>
          <div>
            <span className="font-display text-lg font-bold tracking-tight block leading-none">VERDORA</span>
            <span className="text-[10px] uppercase tracking-[0.22em] text-citrus-400 font-semibold">Executive Command Center</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onToggleTheme}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium transition"
            title="Toggle Light/Dark UI Mode"
          >
            {darkMode ? <Sun className="w-3.5 h-3.5 text-citrus-400" /> : <Moon className="w-3.5 h-3.5 text-sage-200" />}
            <span className="hidden sm:inline">{darkMode ? 'Light UI' : 'Dark UI'}</span>
          </button>
          <a
            href={BUYER_PORTAL_URL}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium transition"
          >
            Buyer Store <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* Main Split Grid */}
      <div className="flex-1 flex items-center justify-center px-4 sm:px-6 lg:px-8 pb-10">
        <div className="max-w-6xl w-full grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left: Auth Card */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="lg:col-span-5 bg-white dark:bg-charcoal-900 text-charcoal-900 dark:text-cream-50 rounded-3xl p-7 sm:p-8 shadow-2xl border border-white/10 flex flex-col justify-between"
          >
            <div className="space-y-5">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-forest-900 flex items-center justify-center shrink-0">
                  <Shield className="w-5 h-5 text-citrus-400" />
                </div>
                <div>
                  <h1 className="font-display text-2xl font-bold text-forest-950 dark:text-cream-50">Portal Sign In</h1>
                  <p className="text-xs text-charcoal-700 dark:text-sage-300">Owner, Super Admin & Granted Managers</p>
                </div>
              </div>

              <div className="flex rounded-full bg-cream-200 dark:bg-charcoal-800 p-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className={`flex-1 py-2 rounded-full transition ${
                    mode === 'login' ? 'bg-forest-900 text-cream-50 shadow-sm' : 'text-charcoal-700 dark:text-sage-300'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setMode('create_owner')}
                  className={`flex-1 py-2 rounded-full transition ${
                    mode === 'create_owner' ? 'bg-forest-900 text-cream-50 shadow-sm' : 'text-charcoal-700 dark:text-sage-300'
                  }`}
                >
                  Create Store Owner
                </button>
              </div>

              <AnimatePresence mode="wait">
                {mode === 'login' ? (
                  <motion.form
                    key="login-form"
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 8 }}
                    onSubmit={handleSubmit}
                    className="space-y-4"
                  >
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-charcoal-700 dark:text-sage-300 mb-1">
                        Staff Email or Mobile
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-forest-700 dark:text-sage-300 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          required
                          value={identifier}
                          onChange={(e) => setIdentifier(e.target.value)}
                          placeholder="owner@verdora.in"
                          className="w-full pl-10 pr-4 py-3 rounded-xl border border-forest-900/15 dark:border-white/10 bg-cream-50 dark:bg-charcoal-800 text-sm focus:outline-none focus:ring-2 focus:ring-forest-600/40"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-charcoal-700 dark:text-sage-300 mb-1">
                        Password
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-forest-700 dark:text-sage-300 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="password"
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full pl-10 pr-4 py-3 rounded-xl border border-forest-900/15 dark:border-white/10 bg-cream-50 dark:bg-charcoal-800 text-sm focus:outline-none focus:ring-2 focus:ring-forest-600/40"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full py-3.5 rounded-full bg-forest-900 text-cream-50 font-bold text-sm hover:bg-forest-800 transition flex items-center justify-center gap-2 shadow-lg disabled:opacity-50"
                    >
                      {submitting ? 'Verifying...' : 'Access Management Portal'} <ArrowRight className="w-4 h-4" />
                    </button>
                  </motion.form>
                ) : (
                  <motion.form
                    key="owner-form"
                    initial={{ opacity: 0, x: 8 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -8 }}
                    onSubmit={handleCreateOwner}
                    className="space-y-3"
                  >
                    <input required placeholder="Owner Full Name" value={ownerForm.full_name} onChange={(e) => setOwnerForm({ ...ownerForm, full_name: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl border border-forest-900/15 dark:border-white/10 text-sm bg-cream-50 dark:bg-charcoal-800" />
                    <input required type="email" placeholder="Owner Email" value={ownerForm.email} onChange={(e) => setOwnerForm({ ...ownerForm, email: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl border border-forest-900/15 dark:border-white/10 text-sm bg-cream-50 dark:bg-charcoal-800" />
                    <input placeholder="Mobile (+91...)" value={ownerForm.mobile} onChange={(e) => setOwnerForm({ ...ownerForm, mobile: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl border border-forest-900/15 dark:border-white/10 text-sm bg-cream-50 dark:bg-charcoal-800" />
                    <input required minLength={6} type="password" placeholder="Password (min 6 chars)" value={ownerForm.password} onChange={(e) => setOwnerForm({ ...ownerForm, password: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl border border-forest-900/15 dark:border-white/10 text-sm bg-cream-50 dark:bg-charcoal-800" />
                    <input required placeholder="Store Setup Key (VERDORA-OWNER-2026)" value={ownerForm.provision_key} onChange={(e) => setOwnerForm({ ...ownerForm, provision_key: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl border border-forest-900/15 dark:border-white/10 text-sm font-mono bg-cream-50 dark:bg-charcoal-800" />
                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full py-3.5 rounded-full bg-forest-900 text-cream-50 font-bold text-sm hover:bg-forest-800 transition shadow-lg disabled:opacity-50"
                    >
                      {submitting ? 'Creating Owner...' : 'Create Store Owner & Open Portal'}
                    </button>
                  </motion.form>
                )}
              </AnimatePresence>
            </div>

            <div className="pt-5 mt-5 border-t border-forest-900/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-charcoal-700 dark:text-sage-300">
              <span>Server-side RBAC enforced</span>
              <a href={DELIVERY_PORTAL_URL} className="font-bold text-forest-800 dark:text-citrus-400 inline-flex items-center gap-1 hover:underline">
                <Smartphone className="w-3 h-3" /> Delivery Fleet App
              </a>
            </div>
          </motion.div>

          {/* Right: Separated Role Credential & Direct Login Directory */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.08 }}
            className="lg:col-span-7 bg-white/[0.04] backdrop-blur-xl border border-white/10 rounded-3xl p-6 sm:p-7 flex flex-col justify-between gap-5"
          >
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-citrus-400/15 border border-citrus-400/30 text-citrus-400 text-[10px] font-bold uppercase tracking-wider">
                    <KeyRound className="w-3 h-3" /> Staging Role Directory
                  </span>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-cream-50 mt-2">
                    Member Credentials & Direct Access
                  </h2>
                  <p className="text-xs text-sage-300 mt-0.5">
                    Demo password for seeded accounts: <code className="text-citrus-400 font-bold">Verdora@123</code> • Access works only while account is enabled by the Owner.
                  </p>
                </div>
              </div>

              <div className="space-y-4">
                {MEMBER_SECTIONS.map((section) => {
                  const SectionIcon = section.icon;
                  return (
                    <div key={section.group} className="space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-xs font-bold text-cream-100">
                          <SectionIcon className="w-4 h-4 text-citrus-400" />
                          <span>{section.group}</span>
                        </div>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${section.accent}`}>
                          {section.badge}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {section.members.map((m) => (
                          <div
                            key={m.email}
                            className="group p-3 rounded-2xl bg-forest-950/75 hover:bg-forest-900/90 border border-white/10 hover:border-citrus-400/40 transition flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-cream-50 truncate">{m.label}</p>
                              <p className="text-[11px] text-sage-300 font-mono truncate">{m.email}</p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleCopy(m.email)}
                                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-sage-200 transition"
                                title="Copy email"
                              >
                                {copiedEmail === m.email ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                              </button>
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => handleDirectLogin(m.email)}
                                className="px-2.5 py-1.5 rounded-lg bg-citrus-400 hover:bg-citrus-500 text-forest-950 text-[11px] font-bold transition disabled:opacity-50"
                              >
                                Login →
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-forest-900/60 border border-sage-400/20 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-sage-200">
                <Truck className="w-4 h-4 text-citrus-400 shrink-0" />
                <span>Delivery Partners (`partner1@verdora.in`, `partner2@verdora.in`) sign in on the dedicated Phone App.</span>
              </div>
              <a
                href={DELIVERY_PORTAL_URL}
                className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-cream-50 font-bold text-[11px] inline-flex items-center gap-1"
              >
                Open Fleet App <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  );
}

export function AdminCommandApp() {
  const { user, loading, logout, hasRole } = useAuth();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(() => {
    try {
      return localStorage.getItem('verdora_admin_theme') === 'dark';
    } catch {
      return false;
    }
  });
  const [clockIST, setClockIST] = useState('');

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('verdora_admin_theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  useEffect(() => {
    const updateClock = () => {
      setClockIST(
        new Intl.DateTimeFormat('en-IN', {
          timeZone: 'Asia/Kolkata',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true,
        }).format(new Date())
      );
    };
    updateClock();
    const id = setInterval(updateClock, 1000);
    return () => clearInterval(id);
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-forest-950 text-cream-50 flex items-center justify-center text-sm font-medium">
        Loading RealOne Grocery Command Center...
      </div>
    );
  }

  const isStaff = user && !(user.roles.length === 1 && user.roles[0] === 'CUSTOMER');
  if (!isStaff) {
    return <AdminLoginScreen darkMode={darkMode} onToggleTheme={() => setDarkMode((d) => !d)} />;
  }

  const navItems = [
    ...(hasRole('OWNER', 'SUPER_ADMIN')
      ? [
          { to: '/owner', label: 'Owner Control', icon: LayoutDashboard, desc: 'KPIs, orders & QR' },
          { to: '/access', label: 'Access & Members', icon: UserCheck, desc: 'Create & grant roles' },
        ]
      : []),
    ...(hasRole('OPERATIONS_MANAGER', 'OWNER', 'SUPER_ADMIN')
      ? [{ to: '/operations', label: 'Operations', icon: Package, desc: 'Prep & dispatch queue' }]
      : []),
    ...(hasRole('INVENTORY_MANAGER', 'OWNER', 'SUPER_ADMIN')
      ? [{ to: '/inventory', label: 'Inventory', icon: Boxes, desc: 'Stock & alerts' }]
      : []),
    ...(hasRole('DELIVERY_MANAGER', 'OWNER', 'SUPER_ADMIN')
      ? [{ to: '/delivery-manager', label: 'Fleet Dispatch', icon: Truck, desc: 'Assign partners' }]
      : []),
    ...(hasRole('DELIVERY_PARTNER')
      ? [{ to: '/delivery', label: 'My Deliveries', icon: Truck, desc: 'Assigned orders' }]
      : []),
    ...(hasRole('SUPPORT_STAFF', 'OPERATIONS_MANAGER', 'OWNER', 'SUPER_ADMIN')
      ? [{ to: '/support', label: 'Support Desk', icon: Headphones, desc: 'Customer tickets' }]
      : []),
  ];

  const defaultRoute = navItems[0]?.to || '/owner';

  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-forest-950 text-cream-50">
      <div className="p-5 border-b border-white/10 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-forest-800 border border-sage-400/20 flex items-center justify-center">
            <Leaf className="w-5 h-5 text-citrus-400" />
          </div>
          <div>
            <span className="font-display text-base font-bold leading-none block">REALONE</span>
            <span className="text-[10px] uppercase tracking-widest text-citrus-400 font-semibold">Command OS</span>
          </div>
        </div>
        <button onClick={() => setSidebarOpen(false)} className="lg:hidden p-1.5 rounded-lg hover:bg-white/10">
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = location.pathname === item.to;
          return (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setSidebarOpen(false)}
              className={`flex items-center gap-3 px-3.5 py-2.5 rounded-2xl transition ${
                active
                  ? 'bg-citrus-400 text-forest-950 font-bold shadow-lg'
                  : 'text-sage-100 hover:bg-white/10'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold leading-tight truncate">{item.label}</p>
                <p className={`text-[10px] truncate ${active ? 'text-forest-900/80' : 'text-sage-300/80'}`}>{item.desc}</p>
              </div>
            </Link>
          );
        })}
      </nav>

      {/* External Portal Shortcuts */}
      <div className="p-3 border-t border-white/10 space-y-1.5">
        <p className="px-2 text-[10px] uppercase tracking-wider text-sage-400 font-bold">Linked Portals</p>
        <a
          href={BUYER_PORTAL_URL}
          className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-sage-100 transition"
        >
          <span>Buyer Storefront</span>
          <ExternalLink className="w-3 h-3 text-citrus-400" />
        </a>
        <a
          href={DELIVERY_PORTAL_URL}
          className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-sage-100 transition"
        >
          <span>Delivery Phone App</span>
          <ExternalLink className="w-3 h-3 text-citrus-400" />
        </a>
      </div>

      {/* Signed-in Member Footer */}
      <div className="p-3.5 border-t border-white/10 bg-black/20 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-bold truncate">{user.full_name}</p>
          <p className="text-[10px] text-citrus-400 font-mono truncate">{user.roles[0]}</p>
        </div>
        <button
          onClick={logout}
          className="p-2 rounded-xl bg-white/10 hover:bg-red-900/80 text-cream-50 transition"
          title="Sign Out"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-cream-50 dark:bg-charcoal-950 text-charcoal-900 dark:text-cream-50 transition-colors">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-forest-900/10 dark:border-white/10 sticky top-0 h-screen">
        <SidebarContent />
      </aside>

      {/* Mobile Drawer Sidebar */}
      <AnimatePresence>
        {sidebarOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/60"
              onClick={() => setSidebarOpen(false)}
            />
            <motion.aside
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ type: 'spring', stiffness: 320, damping: 32 }}
              className="relative w-64 h-full z-10 shadow-2xl"
            >
              <SidebarContent />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 bg-white/85 dark:bg-charcoal-900/85 backdrop-blur-md border-b border-forest-900/10 dark:border-white/10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-forest-900/10 dark:border-white/10"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold">
                <Activity className="w-3 h-3 animate-pulse" /> Live Sync
              </span>
              <span className="hidden sm:inline text-charcoal-700 dark:text-sage-300 font-mono">
                {clockIST} IST • Hyderabad Hub
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setDarkMode((d) => !d)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-forest-900/15 dark:border-white/15 bg-cream-50 dark:bg-charcoal-800 text-xs font-semibold hover:bg-cream-200 dark:hover:bg-charcoal-700 transition"
              title="Switch Light / Dark UI Mode"
            >
              {darkMode ? <Sun className="w-3.5 h-3.5 text-citrus-400" /> : <Moon className="w-3.5 h-3.5 text-forest-800" />}
              <span className="hidden sm:inline">{darkMode ? 'Light' : 'Dark'}</span>
            </button>
            <span className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-forest-900 text-cream-50 text-xs font-bold">
              <Shield className="w-3.5 h-3.5 text-citrus-400" /> {user.roles.join(' • ')}
            </span>
          </div>
        </header>

        <main className="flex-1">
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18 }}
            >
              <Routes>
                <Route path="/owner" element={hasRole('OWNER', 'SUPER_ADMIN') ? <OwnerDashboardPage /> : <Navigate to={defaultRoute} replace />} />
                <Route path="/access" element={hasRole('OWNER', 'SUPER_ADMIN') ? <SuperAdminPortal /> : <Navigate to={defaultRoute} replace />} />
                <Route path="/admin" element={hasRole('OWNER', 'SUPER_ADMIN') ? <SuperAdminPortal /> : <Navigate to={defaultRoute} replace />} />
                <Route path="/operations" element={hasRole('OPERATIONS_MANAGER', 'OWNER', 'SUPER_ADMIN') ? <OperationsPortal /> : <Navigate to={defaultRoute} replace />} />
                <Route path="/inventory" element={hasRole('INVENTORY_MANAGER', 'OWNER', 'SUPER_ADMIN') ? <InventoryPortal /> : <Navigate to={defaultRoute} replace />} />
                <Route path="/delivery-manager" element={hasRole('DELIVERY_MANAGER', 'OWNER', 'SUPER_ADMIN') ? <DeliveryManagerPortal /> : <Navigate to={defaultRoute} replace />} />
                <Route path="/delivery" element={hasRole('DELIVERY_PARTNER') ? <DeliveryPartnerPortal /> : <Navigate to={defaultRoute} replace />} />
                <Route path="/support" element={hasRole('SUPPORT_STAFF', 'OPERATIONS_MANAGER', 'OWNER', 'SUPER_ADMIN') ? <SupportPortal /> : <Navigate to={defaultRoute} replace />} />
                <Route path="*" element={<Navigate to={defaultRoute} replace />} />
              </Routes>
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
