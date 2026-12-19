import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell,
} from 'recharts';
import {
  LayoutDashboard, Package, CreditCard, ShoppingBag, Users, Settings, FileText,
  CheckCircle2, AlertTriangle, Plus, ShieldCheck, QrCode, Download, RefreshCw,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { apiRequest, getAccessToken } from '@/lib/api';
import { formatDateTimeIST, formatINR, statusLabel } from '@/lib/format';
import { useOrderSync } from '@/lib/useOrderSync';
import { useToast } from '@/context/ToastContext';

const CHART_COLORS = ['#142a20', '#427f5f', '#eab308', '#7ca47e'];

export function OwnerDashboardPage() {
  const [tab, setTab] = useState('overview');
  const { showToast } = useToast();
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('');

  const { data: overview, refetch: refetchOverview } = useQuery({
    queryKey: ['owner-overview'],
    queryFn: () => apiRequest('/owner/overview'),
    refetchInterval: 5000,
  });

  const { data: analytics } = useQuery({
    queryKey: ['owner-analytics'],
    queryFn: () => apiRequest('/owner/analytics'),
  });

  const { data: ordersData, refetch: refetchOrders } = useQuery({
    queryKey: ['owner-orders', orderSearch, orderStatusFilter],
    queryFn: () =>
      apiRequest(
        `/owner/orders?${new URLSearchParams({
          ...(orderSearch ? { search: orderSearch } : {}),
          ...(orderStatusFilter ? { status_filter: orderStatusFilter } : {}),
        }).toString()}`
      ),
    refetchInterval: 5000,
  });

  const { data: txnData, refetch: refetchTxns } = useQuery({
    queryKey: ['owner-txns'],
    queryFn: () => apiRequest('/owner/transactions'),
    enabled: tab === 'transactions' || tab === 'overview',
  });

  const { data: invData, refetch: refetchInv } = useQuery({
    queryKey: ['owner-inv'],
    queryFn: () => apiRequest('/inventory'),
    enabled: tab === 'products',
  });

  const { data: custData } = useQuery({
    queryKey: ['owner-customers'],
    queryFn: () => apiRequest('/owner/customers'),
    enabled: tab === 'customers',
  });

  const { data: auditData } = useQuery({
    queryKey: ['owner-audit'],
    queryFn: () => apiRequest('/owner/audit-logs'),
    enabled: tab === 'audit',
  });

  const { data: partnersData } = useQuery({
    queryKey: ['delivery-partners'],
    queryFn: () => apiRequest('/delivery/partners'),
    enabled: tab === 'orders',
  });

  const { data: settingsData, refetch: refetchSettings } = useQuery({
    queryKey: ['storefront-settings'],
    queryFn: () => apiRequest('/storefront/settings'),
    enabled: tab === 'settings',
  });

  const { data: catData, refetch: refetchCats } = useQuery({
    queryKey: ['categories'],
    queryFn: () => apiRequest('/categories'),
  });

  const [newProd, setNewProd] = useState({
    category_id: 1, name: '', sku: '', price: '', unit: '500g', initial_stock: '30', short_description: '', image_url: '',
  });
  const [newCatName, setNewCatName] = useState('');
  const [uploadingImg, setUploadingImg] = useState(false);
  const [bizForm, setBizForm] = useState(null);
  const [qrModalOrder, setQrModalOrder] = useState(null);

  const { data: partnerApps, refetch: refetchPartnerApps } = useQuery({
    queryKey: ['owner-partner-apps'],
    queryFn: () => apiRequest('/owner/delivery-partners/applications'),
    enabled: tab === 'partners',
    refetchInterval: 5000,
  });

  const { isLive, syncStatus } = useOrderSync({
    enabled: true,
    onEvent: (evt) => {
      refetchOrders();
      refetchOverview();
      if (tab === 'transactions' || tab === 'overview') refetchTxns();
      if (evt?.event === 'order_created') {
        showToast(
          `New order ${evt.order_number} from ${evt.customer_name || 'Buyer'} (${formatINR(evt.total_amount || 0)})`,
          'success'
        );
      }
    },
  });

  const newOrderCount = (ordersData?.items || []).filter((o) =>
    ['ORDER_PLACED', 'ORDER_CONFIRMED'].includes(o.status)
  ).length;

  const m = overview?.metrics;

  const handleOrderTransition = async (orderId, newStatus) => {
    try {
      await apiRequest(`/owner/orders/${orderId}/status`, {
        method: 'POST',
        body: JSON.stringify({ new_status: newStatus, reason: 'Updated from Owner Control Center' }),
      });
      showToast(`Order moved to ${statusLabel(newStatus)}`);
      refetchOrders();
      refetchOverview();
    } catch (err) {
      showToast(err.message || 'Status update failed', 'error');
    }
  };

  const handleReconcile = async (paymentId, action) => {
    try {
      await apiRequest(`/owner/transactions/${paymentId}/reconcile`, {
        method: 'POST',
        body: JSON.stringify({ action, notes: `Verified in Owner Transaction Center (${action})` }),
      });
      showToast('Transaction updated');
      refetchTxns();
      refetchOverview();
    } catch (err) {
      showToast(err.message || 'Reconciliation failed', 'error');
    }
  };

  const handleCreateProduct = async (e) => {
    e.preventDefault();
    try {
      const res = await apiRequest('/owner/products', {
        method: 'POST',
        body: JSON.stringify({
          ...newProd,
          category_id: Number(newProd.category_id),
          price: Number(newProd.price),
          initial_stock: Number(newProd.initial_stock),
          image_url: newProd.image_url?.trim() || null,
        }),
      });
      showToast('Product created with image!');
      setNewProd({ category_id: newProd.category_id, name: '', sku: '', price: '', unit: '500g', initial_stock: '30', short_description: '', image_url: '' });
      refetchInv();
    } catch (err) {
      showToast(err.message || 'Failed to create product', 'error');
    }
  };

  const handleSuggestImage = async () => {
    try {
      const res = await apiRequest('/owner/products/suggest-image', {
        method: 'POST',
        body: JSON.stringify({ name: newProd.name || 'fresh grocery', category_id: Number(newProd.category_id) }),
      });
      setNewProd((prev) => ({ ...prev, image_url: res.image_url }));
      showToast('Relevant product image selected automatically!');
    } catch (err) {
      showToast(err.message || 'Could not suggest image', 'error');
    }
  };

  const handleProductImageUpload = async (file) => {
    if (!file) return;
    setUploadingImg(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const base = import.meta.env.VITE_API_BASE_URL || '/api/v1';
      const resp = await fetch(`${base}/owner/products/upload-image`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${getAccessToken()}` },
        body: fd,
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error?.message || 'Upload failed');
      setNewProd((prev) => ({ ...prev, image_url: data.image_url }));
      showToast('Product photo uploaded!');
    } catch (err) {
      showToast(err.message || 'Image upload failed', 'error');
    } finally {
      setUploadingImg(false);
    }
  };

  const handleCreateCategory = async (e) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    try {
      const res = await apiRequest('/owner/categories', {
        method: 'POST',
        body: JSON.stringify({ name: newCatName.trim() }),
      });
      await refetchCats();
      setNewProd((prev) => ({ ...prev, category_id: res.category.id }));
      setNewCatName('');
      showToast(`Category "${res.category.name}" added!`);
    } catch (err) {
      showToast(err.message || 'Could not add category', 'error');
    }
  };

  const tabs = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'orders', label: 'Orders', icon: Package },
    { id: 'partners', label: 'Verify Partners', icon: ShieldCheck },
    { id: 'transactions', label: 'Transactions', icon: CreditCard },
    { id: 'products', label: 'Products & Stock', icon: ShoppingBag },
    { id: 'customers', label: 'Customers', icon: Users },
    { id: 'settings', label: 'Settings', icon: Settings },
    { id: 'audit', label: 'Audit Logs', icon: FileText },
  ];

  const handleExportOrdersCsv = () => {
    const rows = ordersData?.items || [];
    if (rows.length === 0) {
      showToast('No orders to export', 'info');
      return;
    }
    const header = ['Order Number', 'Status', 'Payment Method', 'Payment Status', 'Total INR', 'Customer', 'City', 'Assigned Partner', 'Created At'];
    const csvLines = [
      header.join(','),
      ...rows.map((o) =>
        [
          o.order_number,
          o.status,
          o.payment_method,
          o.payment_status,
          o.total_amount,
          `"${(o.shipping_address?.recipient_name || '').replace(/"/g, '""')}"`,
          `"${(o.shipping_address?.city || '').replace(/"/g, '""')}"`,
          `"${(o.assigned_partner?.full_name || 'Unassigned').replace(/"/g, '""')}"`,
          o.created_at,
        ].join(',')
      ),
    ];
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `verdora-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${rows.length} orders to CSV`);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-[0.2em] text-forest-700 dark:text-citrus-400">Executive Command</span>
          <h1 className="font-display text-3xl font-bold text-forest-950 dark:text-cream-50">Owner Control Center</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border ${
              isLive
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
            }`}
            title={isLive ? 'WebSocket live synchronization active' : 'Automatic 5s polling fallback active'}
          >
            <span className={`w-2 h-2 rounded-full ${isLive ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
            {isLive ? 'Live Sync' : syncStatus === 'connecting' ? 'Connecting…' : 'Polling Fallback'}
          </span>
          {newOrderCount > 0 && (
            <button
              onClick={() => setTab('orders')}
              className="px-3 py-1.5 rounded-full bg-citrus-400 text-forest-950 text-xs font-bold shadow-sm"
            >
              {newOrderCount} New Order{newOrderCount === 1 ? '' : 's'}
            </button>
          )}
          <button
            onClick={() => {
              refetchOverview();
              refetchOrders();
              showToast('Synced live data');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-forest-900/15 dark:border-white/15 bg-white dark:bg-charcoal-900 text-xs font-bold hover:bg-cream-100 dark:hover:bg-charcoal-800 transition"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          <button
            onClick={handleExportOrdersCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-forest-900 text-cream-50 text-xs font-bold hover:bg-forest-800 transition"
          >
            <Download className="w-3.5 h-3.5 text-citrus-400" /> Export Orders CSV
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2 pb-2 border-b border-forest-900/10 dark:border-white/10">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold transition ${
                tab === t.id
                  ? 'bg-forest-900 dark:bg-citrus-400 text-cream-50 dark:text-forest-950 shadow-sm'
                  : 'bg-white dark:bg-charcoal-900 border border-forest-900/10 dark:border-white/10 text-charcoal-800 dark:text-sage-100 hover:bg-cream-100 dark:hover:bg-charcoal-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'overview' && m && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-3xl bg-gradient-to-br from-forest-950 to-forest-800 text-cream-50 shadow-lg">
              <p className="text-xs text-sage-200">Net Revenue (Order Value)</p>
              <p className="text-2xl sm:text-3xl font-bold mt-1">{formatINR(m.net_revenue)}</p>
              <p className="text-[11px] text-citrus-400 mt-1">Gross Sales: {formatINR(m.gross_sales)}</p>
            </div>
            <div className="p-5 rounded-3xl bg-white dark:bg-charcoal-900 border border-forest-900/10 dark:border-white/10 shadow-sm">
              <p className="text-xs text-charcoal-700 dark:text-sage-300">Actual Collected Money</p>
              <p className="text-2xl sm:text-3xl font-bold text-forest-800 dark:text-emerald-400 mt-1">{formatINR(m.successful_collections)}</p>
              <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-1">Pending: {formatINR(m.pending_receivables)}</p>
            </div>
            <div className="p-5 rounded-3xl bg-white dark:bg-charcoal-900 border border-forest-900/10 dark:border-white/10 shadow-sm">
              <p className="text-xs text-charcoal-700 dark:text-sage-300">Orders Breakdown</p>
              <p className="text-2xl sm:text-3xl font-bold text-forest-950 dark:text-cream-50 mt-1">{m.total_orders} Total</p>
              <p className="text-[11px] text-charcoal-700 dark:text-sage-300 mt-1">
                Today: {m.todays_orders} • Pending: {m.pending_orders} • Done: {m.completed_orders}
              </p>
            </div>
            <div className="p-5 rounded-3xl bg-white dark:bg-charcoal-900 border border-forest-900/10 dark:border-white/10 shadow-sm">
              <p className="text-xs text-charcoal-700 dark:text-sage-300">Catalog & Customers</p>
              <p className="text-2xl sm:text-3xl font-bold text-forest-950 dark:text-cream-50 mt-1">{m.total_customers} Customers</p>
              <p className="text-[11px] text-red-700 dark:text-red-400 mt-1">
                {m.total_products} Products • {m.low_stock_products} Low Stock
              </p>
            </div>
          </div>

          {/* Quick Action Strip */}
          <div className="p-4 rounded-3xl bg-white dark:bg-charcoal-900 border border-forest-900/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-bold uppercase tracking-wider text-forest-800 dark:text-citrus-400">Quick Operations</span>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => setTab('orders')} className="px-3.5 py-1.5 rounded-full bg-forest-50 dark:bg-forest-900/60 text-forest-900 dark:text-cream-50 text-xs font-bold hover:bg-forest-100">
                Pending Orders ({m.pending_orders})
              </button>
              <button onClick={() => setTab('partners')} className="px-3.5 py-1.5 rounded-full bg-amber-50 dark:bg-amber-900/30 text-amber-900 dark:text-amber-300 text-xs font-bold hover:bg-amber-100">
                Verify Delivery Partners
              </button>
              <button onClick={() => setTab('transactions')} className="px-3.5 py-1.5 rounded-full bg-emerald-50 dark:bg-emerald-900/30 text-emerald-900 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-100">
                Reconcile Payments
              </button>
              <button onClick={() => setTab('products')} className="px-3.5 py-1.5 rounded-full bg-red-50 dark:bg-red-900/30 text-red-800 dark:text-red-300 text-xs font-bold hover:bg-red-100">
                Low Stock ({m.low_stock_products})
              </button>
            </div>
          </div>

          {analytics?.analytics && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="p-6 rounded-3xl bg-white dark:bg-charcoal-900 border border-forest-900/10 dark:border-white/10">
                <h2 className="font-display text-lg font-bold text-forest-950 dark:text-cream-50 mb-4">Daily Order Value (INR)</h2>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.analytics.daily_series}>
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="order_value" fill="#427f5f" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="p-6 rounded-3xl bg-white dark:bg-charcoal-900 border border-forest-900/10 dark:border-white/10">
                <h2 className="font-display text-lg font-bold text-forest-950 dark:text-cream-50 mb-4">Payment Method Distribution</h2>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={analytics.analytics.payment_method_distribution}
                        dataKey="amount"
                        nameKey="method"
                        cx="50%"
                        cy="50%"
                        outerRadius={80}
                        label
                      >
                        {analytics.analytics.payment_method_distribution.map((_, idx) => (
                          <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'orders' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <input
              value={orderSearch}
              onChange={(e) => setOrderSearch(e.target.value)}
              placeholder="Search order number..."
              className="px-4 py-2 rounded-full border bg-white text-sm"
            />
            <select
              value={orderStatusFilter}
              onChange={(e) => setOrderStatusFilter(e.target.value)}
              className="px-4 py-2 rounded-full border bg-white text-sm"
            >
              <option value="">All Statuses</option>
              <option value="ORDER_PLACED">Order Placed</option>
              <option value="ORDER_CONFIRMED">Order Confirmed</option>
              <option value="PREPARING">Preparing</option>
              <option value="OUT_FOR_DELIVERY">Out For Delivery</option>
              <option value="DELIVERED">Delivered</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>

          <div className="space-y-3">
            {(ordersData?.items || []).map((o) => (
              <div key={o.id} className="p-5 rounded-3xl bg-white border border-forest-900/10 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="font-mono font-bold text-forest-950">{o.order_number}</span>
                    <span className="ml-3 text-[11px] font-mono text-charcoal-700">Ordered: {formatDateTimeIST(o.created_at)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-3 py-1 rounded-full bg-forest-100 text-forest-900 text-xs font-bold">
                      {statusLabel(o.status)}
                    </span>
                    <span className="font-bold text-forest-950">{formatINR(o.total_amount)}</span>
                  </div>
                </div>
                <div className="text-xs text-charcoal-700 space-y-1">
                  <p>
                    <strong>Payment:</strong> {o.payment_method} ({o.payment_status})
                    {o.assigned_partner && (
                      <span className="ml-2 font-bold text-forest-800">
                        • Assigned: {o.assigned_partner.full_name} ({o.assigned_partner.assignment_status})
                      </span>
                    )}
                  </p>
                  <p>
                    <strong>Customer:</strong> {o.customer?.full_name || o.shipping_address?.recipient_name}
                    {(o.customer?.mobile || o.shipping_address?.recipient_phone) && (
                      <span className="ml-2">📞 {o.customer?.mobile || o.shipping_address?.recipient_phone}</span>
                    )}
                    {o.customer?.email && (
                      <span className="ml-2">✉️ {o.customer.email}</span>
                    )}
                  </p>
                  <p>
                    <strong>Address:</strong> {o.shipping_address?.line1}, {o.shipping_address?.city} - {o.shipping_address?.postal_code}
                  </p>
                  {(o.items || []).length > 0 && (
                    <p>
                      <strong>Items:</strong> {o.items.map((it) => `${it.product_name} × ${it.quantity}`).join(', ')}
                    </p>
                  )}
                </div>
                {(o.status_history || []).length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {o.status_history.slice(-4).map((sh, idx) => (
                      <span key={idx} className="px-2.5 py-1 rounded-full bg-cream-100 border border-forest-900/10 text-[10px] font-mono text-forest-900">
                        <strong>{statusLabel(sh.new_status)}:</strong> {formatDateTimeIST(sh.created_at)}
                      </span>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap gap-2 pt-2">
                  {o.status === 'ORDER_PLACED' && (
                    <button onClick={() => handleOrderTransition(o.id, 'ORDER_CONFIRMED')} className="px-3 py-1.5 rounded-full bg-forest-900 text-cream-50 text-xs font-bold">
                      Confirm Order
                    </button>
                  )}
                  {o.status === 'ORDER_CONFIRMED' && (
                    <button onClick={() => handleOrderTransition(o.id, 'PREPARING')} className="px-3 py-1.5 rounded-full bg-forest-800 text-cream-50 text-xs font-bold">
                      Start Preparing
                    </button>
                  )}
                  {o.status === 'PREPARING' && (
                    <button onClick={() => handleOrderTransition(o.id, 'READY_FOR_DISPATCH')} className="px-3 py-1.5 rounded-full bg-forest-700 text-cream-50 text-xs font-bold">
                      Ready for Dispatch
                    </button>
                  )}
                  {['ORDER_CONFIRMED', 'PREPARING', 'READY_FOR_DISPATCH'].includes(o.status) && (partnersData?.items || []).length > 0 && (
                    <select
                      defaultValue=""
                      onChange={async (e) => {
                        if (!e.target.value) return;
                        try {
                          await apiRequest('/delivery/assign', {
                            method: 'POST',
                            body: JSON.stringify({ order_id: o.id, delivery_partner_id: Number(e.target.value) }),
                          });
                          showToast('Order forwarded to delivery partner');
                          refetchOrders();
                          refetchOverview();
                        } catch (err) {
                          showToast(err.message || 'Could not assign partner', 'error');
                        }
                      }}
                      className="px-3 py-1.5 rounded-full bg-citrus-400 text-forest-950 text-xs font-bold"
                    >
                      <option value="">Forward to Delivery Partner...</option>
                      {(partnersData?.items || []).map((dp) => (
                        <option key={dp.id} value={dp.id}>{dp.full_name} ({dp.service_zone})</option>
                      ))}
                    </select>
                  )}
                  <button
                    onClick={async () => {
                      const res = await apiRequest(`/owner/orders/${o.id}/generate-qr`, { method: 'POST' });
                      setQrModalOrder(res);
                      showToast(`QR ready for ${o.order_number}`);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-cream-200 text-forest-950 text-xs font-bold hover:bg-cream-300"
                  >
                    <QrCode className="w-3.5 h-3.5" /> Generate / Show QR
                  </button>
                  {o.cancellation_requested && (
                    <button
                      onClick={async () => {
                        await apiRequest(`/owner/orders/${o.id}/cancellation-decision`, {
                          method: 'POST',
                          body: JSON.stringify({ approve: true, reason: 'Approved by owner' }),
                        });
                        showToast('Cancellation approved');
                        refetchOrders();
                      }}
                      className="px-3 py-1.5 rounded-full bg-red-600 text-white text-xs font-bold"
                    >
                      Approve Cancellation
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {qrModalOrder && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setQrModalOrder(null)}>
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full text-center space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-display text-xl font-bold text-forest-950">Buyer Invoice Delivery QR</h3>
            <p className="text-xs font-mono font-bold text-forest-800">{qrModalOrder.order_number}</p>
            <div className="inline-block p-3 bg-cream-50 rounded-2xl border">
              <QRCodeSVG value={qrModalOrder.delivery_qr_token} size={160} fgColor="#142a20" />
            </div>
            <p className="font-mono text-xs font-bold text-charcoal-800">{qrModalOrder.delivery_qr_token}</p>
            <button onClick={() => setQrModalOrder(null)} className="w-full py-2.5 rounded-full bg-forest-900 text-cream-50 text-xs font-bold">
              Close
            </button>
          </div>
        </div>
      )}

      {tab === 'partners' && (
        <div className="space-y-4">
          <h2 className="font-display text-2xl font-bold text-forest-950">Delivery Partner Verification (Hyderabad)</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(partnerApps?.items || []).map((p) => (
              <div key={p.id} className="p-5 rounded-3xl bg-white border border-forest-900/10 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {p.photo_url ? (
                      <img src={p.photo_url} alt={p.full_name} className="w-12 h-12 rounded-2xl object-cover border" />
                    ) : (
                      <div className="w-12 h-12 rounded-2xl bg-forest-100 flex items-center justify-center font-bold text-forest-900">
                        {p.full_name?.[0]}
                      </div>
                    )}
                    <div>
                      <p className="font-bold text-forest-950">{p.full_name}</p>
                      <p className="text-xs text-charcoal-700">{p.email} • {p.mobile}</p>
                    </div>
                  </div>
                  <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                    p.verification_status === 'APPROVED'
                      ? 'bg-forest-100 text-forest-900'
                      : p.verification_status === 'REJECTED'
                      ? 'bg-red-100 text-red-700'
                      : 'bg-amber-100 text-amber-900'
                  }`}>
                    {p.verification_status}
                  </span>
                </div>
                <p className="text-xs text-charcoal-700">
                  {p.vehicle_type} ({p.vehicle_number}) • Zone: {p.service_zone} • OTP Verified: <strong>{p.otp_verified ? 'Yes' : 'No'}</strong>
                </p>
                {p.document_url && (
                  <a href={p.document_url} target="_blank" rel="noreferrer" className="inline-block text-xs font-bold text-forest-800 underline">
                    View Uploaded ID / License Document →
                  </a>
                )}
                {p.verification_status !== 'APPROVED' && (
                  <div className="flex gap-2 pt-2">
                    <button
                      onClick={async () => {
                        await apiRequest(`/owner/delivery-partners/${p.id}/verify`, {
                          method: 'POST',
                          body: JSON.stringify({ action: 'APPROVE', notes: 'Approved by Owner' }),
                        });
                        showToast(`Approved ${p.full_name} for Hyderabad deliveries`);
                        refetchPartnerApps();
                      }}
                      className="px-4 py-2 rounded-full bg-forest-900 text-cream-50 text-xs font-bold"
                    >
                      Approve & Grant Delivery Access
                    </button>
                    <button
                      onClick={async () => {
                        await apiRequest(`/owner/delivery-partners/${p.id}/verify`, {
                          method: 'POST',
                          body: JSON.stringify({ action: 'REJECT', notes: 'Documents incomplete' }),
                        });
                        showToast('Partner rejected', 'info');
                        refetchPartnerApps();
                      }}
                      className="px-4 py-2 rounded-full bg-red-50 text-red-700 text-xs font-bold"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'transactions' && (
        <div className="bg-white rounded-3xl border border-forest-900/10 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-cream-100 text-forest-950 font-bold uppercase">
              <tr>
                <th className="p-4">Transaction Ref</th>
                <th className="p-4">Order ID</th>
                <th className="p-4">Method</th>
                <th className="p-4">Amount</th>
                <th className="p-4">Status</th>
                <th className="p-4">Reconciliation</th>
                <th className="p-4">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-forest-900/5">
              {(txnData?.transactions || []).map((t) => (
                <tr key={t.id}>
                  <td className="p-4 font-mono font-bold">{t.transaction_ref}</td>
                  <td className="p-4">#{t.order_id}</td>
                  <td className="p-4">{t.payment_method} ({t.provider})</td>
                  <td className="p-4 font-bold">{formatINR(t.amount)}</td>
                  <td className="p-4">{t.status}</td>
                  <td className="p-4">
                    <span className={`px-2.5 py-1 rounded-full font-bold ${
                      t.reconciliation_status === 'VERIFIED' ? 'bg-forest-100 text-forest-900' : 'bg-amber-100 text-amber-900'
                    }`}>
                      {t.reconciliation_status}
                    </span>
                  </td>
                  <td className="p-4 flex gap-2">
                    {t.provider === 'COD' && t.status === 'PENDING' && (
                      <button
                        onClick={() => handleReconcile(t.id, 'VERIFY_COD_COLLECTION')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-forest-900 text-cream-50 font-bold"
                      >
                        <CheckCircle2 className="w-3 h-3" /> Verify COD
                      </button>
                    )}
                    {t.provider === 'RAZORPAY' && t.status === 'CAPTURED' && t.reconciliation_status !== 'VERIFIED' && (
                      <button
                        onClick={() => handleReconcile(t.id, 'RECONCILE_PROVIDER')}
                        className="px-2.5 py-1 rounded-full bg-forest-800 text-white font-bold"
                      >
                        Reconcile
                      </button>
                    )}
                    {t.reconciliation_status !== 'DISCREPANCY' && (
                      <button
                        onClick={() => handleReconcile(t.id, 'FLAG_DISCREPANCY')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-50 text-red-700 font-bold"
                      >
                        <AlertTriangle className="w-3 h-3" /> Flag
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'products' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 space-y-4">
            <form onSubmit={handleCreateProduct} className="p-6 rounded-3xl bg-white dark:bg-charcoal-900 border border-forest-900/10 dark:border-white/10 space-y-3 h-fit">
              <h2 className="font-display text-lg font-bold flex items-center gap-2"><Plus className="w-4 h-4" /> Add New Product</h2>
              <select
                value={newProd.category_id}
                onChange={(e) => setNewProd({ ...newProd, category_id: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl border text-sm bg-cream-50 dark:bg-charcoal-800"
              >
                {(catData?.items || []).map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <input required placeholder="Product Name (e.g. Organic Broccoli)" value={newProd.name} onChange={(e) => setNewProd({ ...newProd, name: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-sm" />
              <input required placeholder="SKU (e.g. VRD-VEG-099)" value={newProd.sku} onChange={(e) => setNewProd({ ...newProd, sku: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-sm" />
              <div className="grid grid-cols-2 gap-2">
                <input required type="number" placeholder="Price (₹)" value={newProd.price} onChange={(e) => setNewProd({ ...newProd, price: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-sm" />
                <input required placeholder="Unit (500g)" value={newProd.unit} onChange={(e) => setNewProd({ ...newProd, unit: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-sm" />
              </div>
              <input required type="number" placeholder="Initial Stock" value={newProd.initial_stock} onChange={(e) => setNewProd({ ...newProd, initial_stock: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-sm" />
              <input placeholder="Short Description" value={newProd.short_description} onChange={(e) => setNewProd({ ...newProd, short_description: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-sm" />

              {/* Image Upload OR Auto-Match */}
              <div className="p-3 rounded-2xl bg-cream-50 dark:bg-charcoal-800 border border-forest-900/10 space-y-2">
                <p className="text-[11px] font-bold text-forest-900 dark:text-citrus-400">Product Image (Upload or Auto-Generate)</p>
                {newProd.image_url && (
                  <img src={newProd.image_url} alt="Preview" className="w-full h-32 object-cover rounded-xl border" />
                )}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleSuggestImage}
                    className="py-1.5 px-2.5 rounded-xl bg-citrus-400 text-forest-950 text-[11px] font-bold hover:bg-citrus-500"
                  >
                    ✨ Auto-Pick Image
                  </button>
                  <label className="py-1.5 px-2.5 rounded-xl bg-forest-900 text-cream-50 text-[11px] font-bold text-center cursor-pointer hover:bg-forest-800">
                    {uploadingImg ? 'Uploading...' : '📤 Upload Photo'}
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => handleProductImageUpload(e.target.files?.[0])} />
                  </label>
                </div>
                <input
                  placeholder="Or paste image URL (optional — auto-assigned if blank)"
                  value={newProd.image_url}
                  onChange={(e) => setNewProd({ ...newProd, image_url: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border text-[11px] bg-white dark:bg-charcoal-900"
                />
              </div>

              <button type="submit" className="w-full py-2.5 rounded-full bg-forest-900 text-cream-50 text-xs font-bold hover:bg-forest-800">
                Create Product
              </button>
            </form>

            {/* Create New Category */}
            <form onSubmit={handleCreateCategory} className="p-5 rounded-3xl bg-white dark:bg-charcoal-900 border border-forest-900/10 dark:border-white/10 space-y-2.5">
              <h3 className="font-display text-sm font-bold">+ Add New Grocery Category</h3>
              <div className="flex gap-2">
                <input
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="e.g. Fresh Fruits, Bakery..."
                  className="flex-1 px-3 py-2 rounded-xl border text-xs"
                />
                <button type="submit" className="px-4 py-2 rounded-xl bg-forest-900 text-cream-50 text-xs font-bold">
                  Add
                </button>
              </div>
            </form>
          </div>

          <div className="lg:col-span-8 bg-white rounded-3xl border border-forest-900/10 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-cream-100 font-bold uppercase">
                <tr>
                  <th className="p-4">Product</th>
                  <th className="p-4">SKU</th>
                  <th className="p-4">Stock</th>
                  <th className="p-4">Reserved</th>
                  <th className="p-4">Available</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-forest-900/5">
                {(invData?.items || []).map((i) => (
                  <tr key={i.product_id}>
                    <td className="p-4 font-semibold">{i.product_name}</td>
                    <td className="p-4 font-mono">{i.sku}</td>
                    <td className="p-4">{i.stock_quantity}</td>
                    <td className="p-4">{i.reserved_quantity}</td>
                    <td className="p-4">
                      <span className={`font-bold ${i.is_low_stock ? 'text-red-600' : 'text-forest-800'}`}>
                        {i.available_quantity} {i.is_low_stock ? '(Low)' : ''}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'customers' && (
        <div className="bg-white rounded-3xl border border-forest-900/10 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-cream-100 font-bold uppercase">
              <tr>
                <th className="p-4">Name</th>
                <th className="p-4">Email</th>
                <th className="p-4">Mobile</th>
                <th className="p-4">Orders</th>
                <th className="p-4">Total Value</th>
                <th className="p-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-forest-900/5">
              {(custData?.items || []).map((c) => (
                <tr key={c.id}>
                  <td className="p-4 font-bold">{c.full_name}</td>
                  <td className="p-4">{c.email}</td>
                  <td className="p-4">{c.mobile || '—'}</td>
                  <td className="p-4">{c.order_count}</td>
                  <td className="p-4 font-bold">{formatINR(c.total_spent)}</td>
                  <td className="p-4">{c.account_status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'settings' && settingsData?.settings && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await apiRequest('/owner/settings', {
              method: 'PUT',
              body: JSON.stringify(bizForm || settingsData.settings),
            });
            showToast('Business settings updated');
            refetchSettings();
          }}
          className="p-6 rounded-3xl bg-white border border-forest-900/10 grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-3xl"
        >
          <div>
            <label className="block text-xs font-bold mb-1">Business Name</label>
            <input
              defaultValue={settingsData.settings.business_name}
              onChange={(e) => setBizForm({ ...(bizForm || settingsData.settings), business_name: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">Delivery Charge (₹)</label>
            <input
              type="number"
              defaultValue={settingsData.settings.delivery_charge}
              onChange={(e) => setBizForm({ ...(bizForm || settingsData.settings), delivery_charge: Number(e.target.value) })}
              className="w-full px-3.5 py-2 rounded-xl border text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">Free Delivery Threshold (₹)</label>
            <input
              type="number"
              defaultValue={settingsData.settings.free_delivery_threshold}
              onChange={(e) => setBizForm({ ...(bizForm || settingsData.settings), free_delivery_threshold: Number(e.target.value) })}
              className="w-full px-3.5 py-2 rounded-xl border text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">Minimum Order Value (₹)</label>
            <input
              type="number"
              defaultValue={settingsData.settings.min_order_value}
              onChange={(e) => setBizForm({ ...(bizForm || settingsData.settings), min_order_value: Number(e.target.value) })}
              className="w-full px-3.5 py-2 rounded-xl border text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <button type="submit" className="px-6 py-2.5 rounded-full bg-forest-900 text-cream-50 text-xs font-bold">
              Save Business Settings
            </button>
          </div>
        </form>
      )}

      {tab === 'audit' && (
        <div className="bg-white rounded-3xl border border-forest-900/10 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-cream-100 font-bold uppercase">
              <tr>
                <th className="p-4">Timestamp</th>
                <th className="p-4">Actor</th>
                <th className="p-4">Action</th>
                <th className="p-4">Entity</th>
                <th className="p-4">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-forest-900/5">
              {(auditData?.items || []).map((l) => (
                <tr key={l.id}>
                  <td className="p-4 whitespace-nowrap">{formatDateTimeIST(l.created_at)}</td>
                  <td className="p-4">{l.actor_email || 'System'}</td>
                  <td className="p-4 font-mono font-bold text-forest-900">{l.action}</td>
                  <td className="p-4">{l.entity_type} #{l.entity_id}</td>
                  <td className="p-4 font-mono text-[11px]">{l.details_json}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
