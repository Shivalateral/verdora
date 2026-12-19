import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Shield, Package, Truck, Headphones, Boxes, CheckCircle2 } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { formatDateTimeIST, formatINR, statusLabel } from '@/lib/format';
import { useToast } from '@/context/ToastContext';

export function SuperAdminPortal() {
  const { showToast } = useToast();
  const { data, refetch } = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => apiRequest('/admin/users'),
  });
  const { data: auditData } = useQuery({
    queryKey: ['admin-audit'],
    queryFn: () => apiRequest('/owner/audit-logs'),
  });

  const [newStaff, setNewStaff] = useState({
    full_name: '',
    email: '',
    mobile: '',
    password: '',
    role_name: 'OPERATIONS_MANAGER',
    department: 'Operations',
  });

  const handleCreateManager = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/admin/users', {
        method: 'POST',
        body: JSON.stringify(newStaff),
      });
      showToast(`Created manager account for ${newStaff.full_name}`);
      setNewStaff({ full_name: '', email: '', mobile: '', password: '', role_name: 'OPERATIONS_MANAGER', department: 'Operations' });
      refetch();
    } catch (err) {
      showToast(err.message || 'Could not create manager', 'error');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-10 space-y-8">
      <div className="flex items-center gap-3">
        <Shield className="w-7 h-7 text-forest-900" />
        <div>
          <h1 className="font-display text-3xl font-bold text-forest-950">Manager Access & Role Control</h1>
          <p className="text-xs text-charcoal-700">Create manager accounts, grant or revoke role permissions, and manage active status</p>
        </div>
      </div>

      <form onSubmit={handleCreateManager} className="p-6 rounded-3xl bg-white border border-forest-900/10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
        <div className="lg:col-span-1">
          <label className="block text-[11px] font-bold uppercase text-charcoal-700 mb-1">Full Name</label>
          <input required value={newStaff.full_name} onChange={(e) => setNewStaff({ ...newStaff, full_name: e.target.value })} placeholder="Rajesh Kumar" className="w-full px-3 py-2 rounded-xl border text-xs" />
        </div>
        <div className="lg:col-span-1">
          <label className="block text-[11px] font-bold uppercase text-charcoal-700 mb-1">Email</label>
          <input required type="email" value={newStaff.email} onChange={(e) => setNewStaff({ ...newStaff, email: e.target.value })} placeholder="rajesh@verdora.in" className="w-full px-3 py-2 rounded-xl border text-xs" />
        </div>
        <div className="lg:col-span-1">
          <label className="block text-[11px] font-bold uppercase text-charcoal-700 mb-1">Password</label>
          <input required minLength={8} type="password" value={newStaff.password} onChange={(e) => setNewStaff({ ...newStaff, password: e.target.value })} placeholder="Min 8 chars" className="w-full px-3 py-2 rounded-xl border text-xs" />
        </div>
        <div className="lg:col-span-1">
          <label className="block text-[11px] font-bold uppercase text-charcoal-700 mb-1">Account Role</label>
          <select value={newStaff.role_name} onChange={(e) => setNewStaff({ ...newStaff, role_name: e.target.value })} className="w-full px-3 py-2 rounded-xl border text-xs bg-cream-50">
            <option value="OWNER">Store Owner</option>
            <option value="SUPER_ADMIN">Admin (Super Admin)</option>
            <option value="OPERATIONS_MANAGER">Operations Manager</option>
            <option value="INVENTORY_MANAGER">Inventory Manager</option>
            <option value="DELIVERY_MANAGER">Delivery Manager</option>
            <option value="DELIVERY_PARTNER">Delivery Partner</option>
            <option value="SUPPORT_STAFF">Support Staff</option>
            <option value="CUSTOMER">Buyer Website Account (Customer)</option>
          </select>
        </div>
        <div className="lg:col-span-1">
          <label className="block text-[11px] font-bold uppercase text-charcoal-700 mb-1">Department</label>
          <input value={newStaff.department} onChange={(e) => setNewStaff({ ...newStaff, department: e.target.value })} placeholder="Operations" className="w-full px-3 py-2 rounded-xl border text-xs" />
        </div>
        <button type="submit" className="py-2.5 px-4 rounded-full bg-forest-900 text-cream-50 text-xs font-bold hover:bg-forest-800">
          + Create Account
        </button>
      </form>

      <div className="bg-white rounded-3xl border border-forest-900/10 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-cream-100 font-bold uppercase">
            <tr>
              <th className="p-4">User</th>
              <th className="p-4">Email</th>
              <th className="p-4">Active Roles (Click × to Revoke)</th>
              <th className="p-4">Grant Role</th>
              <th className="p-4">Account Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-forest-900/5">
            {(data?.users || []).map((u) => (
              <tr key={u.id}>
                <td className="p-4 font-bold">{u.full_name}</td>
                <td className="p-4">{u.email}</td>
                <td className="p-4">
                  <div className="flex flex-wrap gap-1.5">
                    {u.roles.map((r) => (
                      <span key={r} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-forest-100 text-forest-900 font-bold text-[11px]">
                        {r}
                        <button
                          onClick={async () => {
                            try {
                              await apiRequest(`/admin/users/${u.id}/role/${r}`, { method: 'DELETE' });
                              showToast(`Revoked ${r}`);
                              refetch();
                            } catch (err) {
                              showToast(err.message || 'Cannot revoke role', 'error');
                            }
                          }}
                          className="ml-1 text-red-700 hover:text-red-900 font-bold"
                          title={`Revoke ${r}`}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                </td>
                <td className="p-4">
                  <select
                    defaultValue=""
                    onChange={async (e) => {
                      if (!e.target.value) return;
                      try {
                        await apiRequest(`/admin/users/${u.id}/role`, {
                          method: 'POST',
                          body: JSON.stringify({ role_name: e.target.value }),
                        });
                        showToast(`Granted ${e.target.value}`);
                        refetch();
                      } catch (err) {
                        showToast(err.message || 'Failed to grant role', 'error');
                      }
                      e.target.value = '';
                    }}
                    className="px-3 py-1.5 rounded-xl border text-xs bg-cream-50"
                  >
                    <option value="">+ Grant role...</option>
                    {(data?.available_roles || []).map((r) => (
                      <option key={r.id} value={r.name}>{r.name}</option>
                    ))}
                  </select>
                </td>
                <td className="p-4">
                  <button
                    onClick={async () => {
                      try {
                        await apiRequest(`/admin/users/${u.id}/status`, {
                          method: 'PATCH',
                          body: JSON.stringify({ is_active: !u.is_active }),
                        });
                        showToast(u.is_active ? 'Account disabled' : 'Account activated');
                        refetch();
                      } catch (err) {
                        showToast(err.message || 'Status update failed', 'error');
                      }
                    }}
                    className={`px-3 py-1 rounded-full font-bold ${
                      u.is_active ? 'bg-forest-900 text-cream-50' : 'bg-red-100 text-red-700'
                    }`}
                  >
                    {u.is_active ? 'Active' : 'Disabled'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-white rounded-3xl border border-forest-900/10 p-6 space-y-3">
        <h2 className="font-display text-xl font-bold">Recent System Audit Logs</h2>
        {(auditData?.items || []).slice(0, 10).map((l) => (
          <div key={l.id} className="text-xs flex justify-between border-b border-forest-900/5 pb-2">
            <span><strong>{l.action}</strong> ({l.entity_type} #{l.entity_id}) by {l.actor_email || 'System'}</span>
            <span className="text-charcoal-700">{formatDateTimeIST(l.created_at)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function InventoryPortal() {
  const { showToast } = useToast();
  const { data, refetch } = useQuery({
    queryKey: ['inv-list'],
    queryFn: () => apiRequest('/inventory'),
  });
  const [deltaMap, setDeltaMap] = useState({});

  return (
    <div className="max-w-6xl mx-auto px-4 py-10 space-y-6">
      <div className="flex items-center gap-3">
        <Boxes className="w-7 h-7 text-forest-900" />
        <h1 className="font-display text-3xl font-bold text-forest-950">Inventory Manager Console</h1>
      </div>

      <div className="bg-white rounded-3xl border border-forest-900/10 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-cream-100 font-bold uppercase">
            <tr>
              <th className="p-4">Product</th>
              <th className="p-4">Stock</th>
              <th className="p-4">Reserved</th>
              <th className="p-4">Available</th>
              <th className="p-4">Adjust Stock</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-forest-900/5">
            {(data?.items || []).map((i) => (
              <tr key={i.product_id}>
                <td className="p-4 font-bold">{i.product_name} ({i.sku})</td>
                <td className="p-4">{i.stock_quantity}</td>
                <td className="p-4">{i.reserved_quantity}</td>
                <td className="p-4 font-bold">{i.available_quantity} {i.is_low_stock ? '⚠️' : ''}</td>
                <td className="p-4 flex gap-2">
                  <input
                    type="number"
                    placeholder="+10 or -5"
                    value={deltaMap[i.product_id] || ''}
                    onChange={(e) => setDeltaMap({ ...deltaMap, [i.product_id]: e.target.value })}
                    className="w-24 px-2.5 py-1 rounded-lg border"
                  />
                  <button
                    onClick={async () => {
                      const d = Number(deltaMap[i.product_id]);
                      if (!d) return;
                      try {
                        await apiRequest('/inventory/adjust', {
                          method: 'POST',
                          body: JSON.stringify({ product_id: i.product_id, quantity_delta: d, reason: 'Manual inventory adjustment' }),
                        });
                        showToast('Stock updated');
                        refetch();
                      } catch (err) {
                        showToast(err.message || 'Adjustment failed', 'error');
                      }
                    }}
                    className="px-3 py-1 rounded-full bg-forest-900 text-cream-50 font-bold"
                  >
                    Apply
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function OperationsPortal() {
  const { showToast } = useToast();
  const { data, refetch } = useQuery({
    queryKey: ['ops-orders'],
    queryFn: () => apiRequest('/owner/orders'),
  });

  return (
    <div className="max-w-6xl mx-auto px-4 py-10 space-y-6">
      <div className="flex items-center gap-3">
        <Package className="w-7 h-7 text-forest-900" />
        <h1 className="font-display text-3xl font-bold text-forest-950">Operations Manager Console</h1>
      </div>
      <div className="space-y-3">
        {(data?.items || []).map((o) => (
          <div key={o.id} className="p-5 rounded-3xl bg-white border border-forest-900/10 flex flex-wrap justify-between items-center gap-4">
            <div>
              <p className="font-mono font-bold">{o.order_number} • {formatINR(o.total_amount)}</p>
              <p className="text-xs text-charcoal-700">Status: {statusLabel(o.status)}</p>
            </div>
            <div className="flex gap-2">
              {o.status === 'ORDER_CONFIRMED' && (
                <button
                  onClick={async () => {
                    await apiRequest(`/owner/orders/${o.id}/status`, { method: 'POST', body: JSON.stringify({ new_status: 'PREPARING' }) });
                    showToast('Marked Preparing');
                    refetch();
                  }}
                  className="px-4 py-2 rounded-full bg-forest-900 text-cream-50 text-xs font-bold"
                >
                  Mark Preparing
                </button>
              )}
              {o.status === 'PREPARING' && (
                <button
                  onClick={async () => {
                    await apiRequest(`/owner/orders/${o.id}/status`, { method: 'POST', body: JSON.stringify({ new_status: 'READY_FOR_DISPATCH' }) });
                    showToast('Ready for Dispatch');
                    refetch();
                  }}
                  className="px-4 py-2 rounded-full bg-forest-800 text-cream-50 text-xs font-bold"
                >
                  Ready for Dispatch
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DeliveryManagerPortal() {
  const { showToast } = useToast();
  const { data: orders, refetch } = useQuery({
    queryKey: ['dm-orders'],
    queryFn: () => apiRequest('/owner/orders'),
  });
  const { data: partners } = useQuery({
    queryKey: ['dm-partners'],
    queryFn: () => apiRequest('/delivery/partners'),
  });

  return (
    <div className="max-w-6xl mx-auto px-4 py-10 space-y-6">
      <div className="flex items-center gap-3">
        <Truck className="w-7 h-7 text-forest-900" />
        <h1 className="font-display text-3xl font-bold text-forest-950">Delivery Manager Dispatch</h1>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {(partners?.items || []).map((p) => (
          <div key={p.id} className="p-5 rounded-3xl bg-white border border-forest-900/10">
            <p className="font-bold">{p.full_name} ({p.service_zone})</p>
            <p className="text-xs text-charcoal-700">{p.vehicle_type} • {p.vehicle_number} • {p.completed_deliveries} deliveries</p>
          </div>
        ))}
      </div>

      <div className="space-y-3">
        {(orders?.items || []).filter((o) => !['DELIVERED', 'CANCELLED', 'REJECTED'].includes(o.status)).map((o) => (
          <div key={o.id} className="p-5 rounded-3xl bg-white border border-forest-900/10 flex flex-wrap justify-between items-center gap-4">
            <div>
              <p className="font-mono font-bold">{o.order_number}</p>
              <p className="text-xs text-charcoal-700">{o.shipping_address?.line1}, {o.shipping_address?.city} • {statusLabel(o.status)}</p>
            </div>
            <select
              defaultValue=""
              onChange={async (e) => {
                if (!e.target.value) return;
                await apiRequest('/delivery/assign', {
                  method: 'POST',
                  body: JSON.stringify({ order_id: o.id, delivery_partner_id: Number(e.target.value) }),
                });
                showToast('Delivery partner assigned');
                refetch();
              }}
              className="px-4 py-2 rounded-full border text-xs font-bold bg-cream-50"
            >
              <option value="">Assign partner...</option>
              {(partners?.items || []).map((p) => (
                <option key={p.id} value={p.id}>{p.full_name} ({p.service_zone})</option>
              ))}
            </select>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DeliveryPartnerPortal() {
  const { showToast } = useToast();
  const { data, refetch } = useQuery({
    queryKey: ['dp-assignments'],
    queryFn: () => apiRequest('/delivery/my-assignments'),
  });

  return (
    <div className="max-w-4xl mx-auto px-4 py-10 space-y-6">
      <div className="flex items-center gap-3">
        <Truck className="w-7 h-7 text-forest-900" />
        <div>
          <h1 className="font-display text-3xl font-bold text-forest-950">My Assigned Deliveries</h1>
          <p className="text-xs text-charcoal-700">Scoped strictly to your assigned fleet tasks</p>
        </div>
      </div>

      <div className="space-y-4">
        {(data?.items || []).map((a) => (
          <div key={a.assignment_id} className="p-6 rounded-3xl bg-white border border-forest-900/10 space-y-3">
            <div className="flex justify-between items-center">
              <span className="font-mono font-bold text-forest-950">{a.order.order_number}</span>
              <span className="px-3 py-1 rounded-full bg-forest-100 text-forest-900 text-xs font-bold">{a.status}</span>
            </div>
            <p className="text-sm font-semibold">{a.order.shipping_address?.recipient_name} • {a.order.shipping_address?.recipient_phone}</p>
            <p className="text-xs text-charcoal-700">{a.order.shipping_address?.line1}, {a.order.shipping_address?.city} {a.order.shipping_address?.postal_code}</p>
            <p className="text-xs font-bold text-forest-800">
              Payment: {a.order.payment_method} ({formatINR(a.order.total_amount)})
            </p>
            {a.status !== 'DELIVERED' && (
              <div className="flex flex-wrap gap-2 pt-2">
                {a.status === 'ASSIGNED' && (
                  <button
                    onClick={async () => {
                      await apiRequest(`/delivery/my-assignments/${a.assignment_id}/update`, {
                        method: 'POST',
                        body: JSON.stringify({ status: 'OUT_FOR_DELIVERY' }),
                      });
                      showToast('Marked Out for Delivery');
                      refetch();
                    }}
                    className="px-4 py-2 rounded-full bg-forest-900 text-cream-50 text-xs font-bold"
                  >
                    Start Delivery
                  </button>
                )}
                <button
                  onClick={async () => {
                    await apiRequest(`/delivery/my-assignments/${a.assignment_id}/update`, {
                      method: 'POST',
                      body: JSON.stringify({ status: 'DELIVERED', cod_collected: a.order.payment_method === 'COD' }),
                    });
                    showToast('Delivery completed!');
                    refetch();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-citrus-400 text-forest-950 text-xs font-bold"
                >
                  <CheckCircle2 className="w-4 h-4" /> Complete Delivery
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function SupportPortal() {
  const { showToast } = useToast();
  const { data, refetch } = useQuery({
    queryKey: ['support-tickets'],
    queryFn: () => apiRequest('/support/complaints'),
  });
  const [notes, setNotes] = useState({});
  const [internalNotes, setInternalNotes] = useState({});

  return (
    <div className="max-w-5xl mx-auto px-4 py-10 space-y-6">
      <div className="flex items-center gap-3">
        <Headphones className="w-7 h-7 text-forest-900" />
        <h1 className="font-display text-3xl font-bold text-forest-950">Customer Support Desk</h1>
      </div>

      <div className="space-y-4">
        {(data?.items || []).map((c) => (
          <div key={c.id} className="p-6 rounded-3xl bg-white border border-forest-900/10 space-y-3">
            <div className="flex justify-between items-center">
              <span className="font-mono font-bold text-sm">{c.ticket_number}: {c.subject} ({c.category})</span>
              <span className="px-3 py-1 rounded-full bg-forest-100 text-forest-900 text-xs font-bold">{c.status}</span>
            </div>
            <p className="text-sm text-charcoal-700">{c.description}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                placeholder="Customer-visible resolution..."
                value={notes[c.id] || ''}
                onChange={(e) => setNotes({ ...notes, [c.id]: e.target.value })}
                className="px-3 py-2 rounded-xl border text-xs"
              />
              <input
                placeholder="Internal staff notes (hidden from customer)..."
                value={internalNotes[c.id] || c.internal_notes || ''}
                onChange={(e) => setInternalNotes({ ...internalNotes, [c.id]: e.target.value })}
                className="px-3 py-2 rounded-xl border text-xs bg-amber-50/40"
              />
            </div>
            <button
              onClick={async () => {
                await apiRequest(`/support/complaints/${c.id}`, {
                  method: 'PATCH',
                  body: JSON.stringify({
                    status: 'RESOLVED',
                    resolution_notes: notes[c.id] || 'Resolved by support',
                    internal_notes: internalNotes[c.id] || null,
                  }),
                });
                showToast('Ticket resolved');
                refetch();
              }}
              className="px-4 py-2 rounded-full bg-forest-900 text-cream-50 text-xs font-bold"
            >
              Mark Resolved
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
