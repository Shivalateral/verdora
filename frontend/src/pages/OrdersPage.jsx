import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Package, ArrowLeft, Printer, XCircle, Download, QrCode, Mail } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { apiRequest, getAccessToken } from '@/lib/api';
import { formatDateTimeIST, formatINR, statusLabel } from '@/lib/format';
import { useOrderSync } from '@/lib/useOrderSync';
import { useToast } from '@/context/ToastContext';

const TRACKING_STEPS = [
  'ORDER_PLACED',
  'ORDER_CONFIRMED',
  'ORDER_ACCEPTED',
  'PREPARING',
  'READY_FOR_DISPATCH',
  'ASSIGNED_TO_DELIVERY_PARTNER',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

export function OrdersPage() {
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['my-orders'],
    queryFn: () => apiRequest('/orders'),
    refetchInterval: 8000,
  });

  const { isLive } = useOrderSync({
    enabled: true,
    onEvent: () => {
      refetch();
    },
  });

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="flex items-center justify-between gap-3 mb-6">
        <h1 className="font-display text-3xl font-bold text-forest-950">My Orders</h1>
        <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold border ${isLive ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-cream-100 text-charcoal-700 border-forest-900/10'}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
          {isLive ? 'Live Updates' : 'Auto Refresh'}
        </span>
      </div>

      {isLoading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => <div key={i} className="h-28 rounded-3xl bg-cream-200 animate-pulse" />)}
        </div>
      ) : (data?.items || []).length === 0 ? (
        <div className="p-12 text-center rounded-3xl bg-white border border-forest-900/10">
          <Package className="w-10 h-10 text-forest-700 mx-auto mb-3" />
          <p className="font-bold text-lg">No orders placed yet</p>
          <Link to="/products" className="mt-4 inline-block px-6 py-2.5 rounded-full bg-forest-900 text-cream-50 text-xs font-bold">
            Start Shopping
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {(data?.items || []).map((o) => (
            <Link
              key={o.id}
              to={`/orders/${o.id}`}
              className="block p-5 sm:p-6 rounded-3xl bg-white border border-forest-900/10 hover:border-forest-700/40 transition shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="font-mono text-sm font-bold text-forest-950">{o.order_number}</p>
                  <p className="text-xs text-charcoal-700 mt-0.5">{formatDateTimeIST(o.created_at)}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="px-3 py-1 rounded-full bg-forest-100 text-forest-900 text-xs font-bold">
                    {statusLabel(o.status)}
                  </span>
                  <span className="font-bold text-base text-forest-950">{formatINR(o.total_amount)}</span>
                </div>
              </div>
              <p className="text-xs text-charcoal-700 mt-3">
                {o.items.map((i) => `${i.product_name} × ${i.quantity}`).join(', ')}
              </p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function OrderDetailPage() {
  const { orderId } = useParams();
  const [searchParams] = useSearchParams();
  const confirmed = searchParams.get('confirmed') === '1';
  const { showToast } = useToast();
  const [cancelReason, setCancelReason] = useState('');
  const [showCancel, setShowCancel] = useState(false);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['my-order-detail', orderId],
    queryFn: () => apiRequest(`/orders/${orderId}`),
    refetchInterval: 6000,
  });

  useOrderSync({
    enabled: Boolean(orderId),
    onEvent: (evt) => {
      if (!evt?.order_id || String(evt.order_id) === String(orderId)) {
        refetch();
      }
    },
  });

  if (isLoading) return <div className="max-w-4xl mx-auto px-4 py-12"><div className="h-80 rounded-3xl bg-cream-200 animate-pulse" /></div>;
  const order = data?.order;
  if (!order) return <div className="max-w-4xl mx-auto px-4 py-12">Order not found.</div>;

  const currentIdx = TRACKING_STEPS.indexOf(order.status);

  const handleCancel = async (e) => {
    e.preventDefault();
    try {
      await apiRequest(`/orders/${order.id}/cancel-request`, {
        method: 'POST',
        body: JSON.stringify({ reason: cancelReason }),
      });
      showToast('Cancellation request submitted');
      setShowCancel(false);
      refetch();
    } catch (err) {
      showToast(err.message || 'Cannot cancel order', 'error');
    }
  };

  const handleDownloadInvoice = async () => {
    try {
      const base = import.meta.env.VITE_API_BASE_URL || '/api/v1';
      const res = await fetch(`${base}/orders/${order.id}/invoice`, {
        headers: { Authorization: `Bearer ${getAccessToken()}` },
      });
      if (!res.ok) throw new Error('Could not download invoice');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Verdora-Invoice-${order.order_number}.html`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Invoice with QR code downloaded');
    } catch (err) {
      showToast(err.message || 'Download failed', 'error');
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <Link to="/orders" className="inline-flex items-center gap-1.5 text-sm font-semibold text-forest-800 hover:underline">
        <ArrowLeft className="w-4 h-4" /> Back to My Orders
      </Link>

      {confirmed && (
        <div className="p-5 rounded-3xl bg-forest-900 text-cream-50 flex items-center gap-4">
          <CheckCircle2 className="w-8 h-8 text-citrus-400 shrink-0" />
          <div>
            <h2 className="font-display text-xl font-bold">Your order has been received!</h2>
            <p className="text-xs text-sage-200">We are preparing it for confirmation. Download your invoice or show the Delivery QR code below.</p>
          </div>
        </div>
      )}

      <div className="p-6 rounded-3xl bg-white border border-forest-900/10 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-mono text-lg font-bold text-forest-950">{order.order_number}</p>
            <p className="text-xs text-charcoal-700">Placed on {formatDateTimeIST(order.created_at)}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleDownloadInvoice}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-forest-900 text-cream-50 text-xs font-bold hover:bg-forest-800"
            >
              <Download className="w-3.5 h-3.5 text-citrus-400" /> Download Invoice
            </button>
            <button
              onClick={async () => {
                try {
                  const res = await apiRequest(`/orders/${order.id}/resend-invoice`, { method: 'POST' });
                  showToast(res.message || 'Invoice sent to your email');
                } catch (err) {
                  showToast(err.message || 'Could not send invoice email', 'error');
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-forest-100 text-forest-950 text-xs font-bold hover:bg-forest-200"
            >
              <Mail className="w-3.5 h-3.5 text-forest-800" /> Email Invoice & QR
            </button>
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-forest-900/15 text-xs font-semibold hover:bg-cream-100"
            >
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
            {!['OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED', 'REJECTED'].includes(order.status) && !order.cancellation_requested && (
              <button
                onClick={() => setShowCancel((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-red-50 text-red-700 text-xs font-semibold hover:bg-red-100"
              >
                <XCircle className="w-3.5 h-3.5" /> Request Cancel
              </button>
            )}
          </div>
        </div>

        {showCancel && (
          <form onSubmit={handleCancel} className="p-4 rounded-2xl bg-red-50/70 border border-red-200 space-y-3">
            <input
              required
              minLength={5}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Reason for cancellation..."
              className="w-full px-3.5 py-2 rounded-xl border bg-white text-sm"
            />
            <button type="submit" className="px-4 py-2 rounded-full bg-red-700 text-white text-xs font-bold">
              Submit Cancellation Request
            </button>
          </form>
        )}

        {order.delivery_qr_token && order.status !== 'CANCELLED' && (
          <div className="p-4 rounded-2xl bg-forest-50 border border-forest-900/15 flex flex-col sm:flex-row items-center gap-4">
            <div className="p-2 bg-white rounded-xl border">
              <QRCodeSVG value={order.delivery_qr_token} size={96} fgColor="#142a20" />
            </div>
            <div className="text-center sm:text-left">
              <p className="text-xs font-bold uppercase tracking-wider text-forest-800 flex items-center justify-center sm:justify-start gap-1">
                <QrCode className="w-3.5 h-3.5" /> Delivery Verification QR Code
              </p>
              <p className="font-mono text-sm font-bold text-forest-950 mt-1">{order.delivery_qr_token}</p>
              <p className="text-xs text-charcoal-700 mt-1">
                Show this QR code to your Verdora Delivery Partner at your Hyderabad doorstep to verify & complete delivery.
              </p>
            </div>
          </div>
        )}

        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-forest-700 mb-3">
            Systematic Order & Delivery Timeline (Exact IST Timestamps)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {TRACKING_STEPS.map((step, idx) => {
              const historyMatch = [...(order.status_history || [])].reverse().find((sh) => sh.new_status === step);
              const done = currentIdx >= idx || Boolean(historyMatch);
              return (
                <div
                  key={step}
                  className={`p-3 rounded-2xl border text-xs ${
                    done ? 'bg-forest-900 text-cream-50 border-forest-900' : 'bg-cream-50 text-charcoal-700 border-forest-900/10'
                  }`}
                >
                  <p className="font-bold">{idx + 1}. {statusLabel(step)}</p>
                  <p className={`text-[10px] font-mono mt-1 ${done ? 'text-citrus-400' : 'text-charcoal-700/50'}`}>
                    {historyMatch ? formatDateTimeIST(historyMatch.created_at) : done ? 'Completed' : 'Pending'}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {(order.status_history || []).length > 0 && (
          <div className="border-t border-forest-900/10 pt-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-forest-700 mb-2">Timestamp Audit Log</h3>
            <div className="bg-cream-50 rounded-2xl border border-forest-900/10 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-cream-100 text-forest-950 font-bold uppercase text-[10px]">
                  <tr>
                    <th className="p-2.5">Step / Event</th>
                    <th className="p-2.5">Exact Date & Time (IST)</th>
                    <th className="p-2.5">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-forest-900/5">
                  {order.status_history.map((sh, i) => (
                    <tr key={i}>
                      <td className="p-2.5 font-semibold text-forest-950">{statusLabel(sh.new_status)}</td>
                      <td className="p-2.5 font-mono text-[11px] text-forest-800 whitespace-nowrap">{formatDateTimeIST(sh.created_at)}</td>
                      <td className="p-2.5 text-charcoal-700">{sh.reason || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="border-t border-forest-900/10 pt-4 space-y-2">
          {order.items.map((it) => (
            <div key={it.id} className="flex justify-between text-sm">
              <span>{it.product_name} ({it.product_unit}) × {it.quantity}</span>
              <span className="font-semibold">{formatINR(it.line_total)}</span>
            </div>
          ))}
          <div className="border-t border-forest-900/10 pt-3 flex justify-between font-bold text-base text-forest-950">
            <span>Total ({order.payment_method} • {order.payment_status})</span>
            <span>{formatINR(order.total_amount)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
