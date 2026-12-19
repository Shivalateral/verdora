import { useState, useRef, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import jsQR from 'jsqr';
import {
  Truck, Smartphone, Upload, ShieldCheck, CheckCircle2, QrCode, LogOut, MapPin, Phone,
  KeyRound, Camera, Image as ImageIcon, X, Clock, Wallet, User, Navigation,
  Package, ChevronDown, ChevronUp, Copy, Store, Power,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { apiRequest } from '@/lib/api';
import { useOrderSync } from '@/lib/useOrderSync';
import { formatINR, formatDateTimeIST } from '@/lib/format';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1';
const HUB_ADDRESS = 'Road No. 36, Jubilee Hills, Hyderabad, Telangana 500033';
const HUB_PHONE = '+914041239800';
const PAYOUT_PER_DELIVERY_INR = 45; // Configured Verdora partner base payout per completed drop

function formatDuration(totalSeconds) {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function PhoneShell({ children, bottomNav, rightSlot }) {
  const [clockIST, setClockIST] = useState('');

  useEffect(() => {
    const tick = () => {
      setClockIST(
        new Intl.DateTimeFormat('en-IN', {
          timeZone: 'Asia/Kolkata',
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true,
        }).format(new Date())
      );
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="min-h-screen bg-charcoal-950 flex flex-col items-center justify-start sm:justify-center p-0 sm:p-4">
      <div className="w-full max-w-[430px] min-h-screen sm:h-[844px] bg-cream-50 sm:rounded-[38px] sm:border-[7px] sm:border-charcoal-800 shadow-2xl flex flex-col overflow-hidden">
        {/* Live Header with IST Timestamp */}
        <div className="bg-forest-950 text-cream-50 px-4 py-3 shrink-0 space-y-1.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-citrus-400 text-forest-950 flex items-center justify-center shadow">
                <Truck className="w-4 h-4" />
              </div>
              <div>
                <p className="font-display text-sm font-bold leading-none">REALONE FLEET</p>
                <p className="text-[10px] text-sage-300 flex items-center gap-1 mt-0.5">
                  <Smartphone className="w-3 h-3 text-citrus-400" /> Hyderabad Delivery OS
                </p>
              </div>
            </div>
            {rightSlot || (
              <span className="px-2 py-0.5 rounded-full bg-forest-800 text-[10px] font-bold text-citrus-400">
                PHONE APP
              </span>
            )}
          </div>
          <div className="flex items-center justify-between text-[10px] font-mono text-sage-200 border-t border-white/10 pt-1.5">
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3 h-3 text-citrus-400" /> {clockIST} IST
            </span>
            <span className="text-emerald-400 font-bold">● HYD-HUB-01</span>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto">{children}</div>

        {/* Sticky Bottom Mobile Nav */}
        {bottomNav && (
          <div className="shrink-0 bg-white border-t border-forest-900/10 px-2 py-2 grid grid-cols-4 gap-1">
            {bottomNav}
          </div>
        )}
      </div>
    </div>
  );
}

function DeliveryAuthScreen() {
  const { login } = useAuth();
  const { showToast } = useToast();
  const [mode, setMode] = useState('login'); // login | register | otp
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [reg, setReg] = useState({
    full_name: '',
    email: '',
    mobile: '',
    password: '',
    vehicle_type: 'Electric Scooter',
    vehicle_number: '',
    service_zone: 'Banjara Hills & Jubilee Hills, Hyderabad',
  });
  const [photoFile, setPhotoFile] = useState(null);
  const [docFile, setDocFile] = useState(null);
  const [otpEmail, setOtpEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [testOtpHint, setTestOtpHint] = useState('');

  const handleLogin = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const u = await login(identifier, password);
      if (!u.roles.includes('DELIVERY_PARTNER')) {
        showToast('This phone portal is restricted to verified Delivery Partners.', 'error');
      } else {
        showToast(`Welcome, ${u.full_name}`);
      }
    } catch (err) {
      showToast(err.message || 'Login failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    if (!photoFile || !docFile) {
      showToast('Please upload both your photo and ID/license document.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const fd = new FormData();
      Object.entries(reg).forEach(([k, v]) => fd.append(k, v));
      fd.append('photo', photoFile);
      fd.append('document', docFile);

      const res = await fetch(`${API_BASE}/delivery-onboarding/register`, { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Registration failed');

      setOtpEmail(data.email);
      setTestOtpHint(data.test_otp_code || '');
      setMode('otp');
      showToast('Documents uploaded! Enter OTP to verify your mobile.');
    } catch (err) {
      showToast(err.message || 'Could not submit application', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiRequest('/delivery-onboarding/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ email: otpEmail, otp_code: otpCode }),
      });
      showToast(res.message);
      setMode('login');
      setIdentifier(otpEmail);
    } catch (err) {
      showToast(err.message || 'Invalid OTP', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PhoneShell>
      <div className="p-5 space-y-5">
        <div className="flex rounded-full bg-cream-200 p-1 text-xs font-bold">
          <button
            onClick={() => setMode('login')}
            className={`flex-1 py-2 rounded-full transition ${mode === 'login' ? 'bg-forest-900 text-cream-50' : 'text-charcoal-700'}`}
          >
            Partner Login
          </button>
          <button
            onClick={() => setMode('register')}
            className={`flex-1 py-2 rounded-full transition ${mode !== 'login' ? 'bg-forest-900 text-cream-50' : 'text-charcoal-700'}`}
          >
            Join Fleet (OTP + Docs)
          </button>
        </div>

        {mode === 'login' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <div className="bg-white p-5 rounded-3xl border border-forest-900/10 space-y-3 shadow-sm">
              <h1 className="font-display text-xl font-bold text-forest-950">Delivery Partner Sign In</h1>
              <input
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="Email or Mobile (+91...)"
                className="w-full px-3.5 py-3 rounded-xl border text-sm bg-cream-50"
              />
              <input
                required
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="w-full px-3.5 py-3 rounded-xl border text-sm bg-cream-50"
              />
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-full bg-forest-900 text-cream-50 font-bold text-sm"
              >
                {submitting ? 'Signing in...' : 'Sign In'}
              </button>
              <p className="text-[11px] text-charcoal-700 text-center pt-1">
                New delivery partner? Switch to <strong>Join Fleet (OTP + Docs)</strong> above to apply.
              </p>
            </div>
          </form>
        )}

        {mode === 'register' && (
          <form onSubmit={handleRegister} className="bg-white p-5 rounded-3xl border border-forest-900/10 space-y-3 shadow-sm">
            <h1 className="font-display text-lg font-bold text-forest-950">New Partner Application</h1>
            <p className="text-[11px] text-charcoal-700">Your photo & ID document are sent to the Owner for verification.</p>
            <input required placeholder="Full Name" value={reg.full_name} onChange={(e) => setReg({ ...reg, full_name: e.target.value })} className="w-full px-3 py-2.5 rounded-xl border text-xs" />
            <input required type="email" placeholder="Email" value={reg.email} onChange={(e) => setReg({ ...reg, email: e.target.value })} className="w-full px-3 py-2.5 rounded-xl border text-xs" />
            <input required placeholder="Mobile (+91...)" value={reg.mobile} onChange={(e) => setReg({ ...reg, mobile: e.target.value })} className="w-full px-3 py-2.5 rounded-xl border text-xs" />
            <input required minLength={8} type="password" placeholder="Password (min 8 chars)" value={reg.password} onChange={(e) => setReg({ ...reg, password: e.target.value })} className="w-full px-3 py-2.5 rounded-xl border text-xs" />
            <input required placeholder="Vehicle Number (e.g. TS-09-EV-1234)" value={reg.vehicle_number} onChange={(e) => setReg({ ...reg, vehicle_number: e.target.value })} className="w-full px-3 py-2.5 rounded-xl border text-xs" />
            <select value={reg.service_zone} onChange={(e) => setReg({ ...reg, service_zone: e.target.value })} className="w-full px-3 py-2.5 rounded-xl border text-xs bg-cream-50">
              <option value="Banjara Hills & Jubilee Hills, Hyderabad">Banjara Hills & Jubilee Hills, Hyderabad</option>
              <option value="HITEC City & Madhapur, Hyderabad">HITEC City & Madhapur, Hyderabad</option>
              <option value="Gachibowli & Kondapur, Hyderabad">Gachibowli & Kondapur, Hyderabad</option>
            </select>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-forest-900 flex items-center gap-1"><Upload className="w-3 h-3" /> Partner Photo (Selfie)</label>
              <input required type="file" accept="image/*" onChange={(e) => setPhotoFile(e.target.files?.[0] || null)} className="w-full text-xs" />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-forest-900 flex items-center gap-1"><Upload className="w-3 h-3" /> Driving License / Aadhaar</label>
              <input required type="file" accept="image/*,.pdf" onChange={(e) => setDocFile(e.target.files?.[0] || null)} className="w-full text-xs" />
            </div>
            <button type="submit" disabled={submitting} className="w-full py-3 rounded-full bg-forest-900 text-cream-50 font-bold text-xs">
              {submitting ? 'Uploading...' : 'Submit & Send OTP'}
            </button>
          </form>
        )}

        {mode === 'otp' && (
          <form onSubmit={handleVerifyOtp} className="bg-white p-5 rounded-3xl border border-forest-900/10 space-y-3 shadow-sm">
            <div className="flex items-center gap-2 text-forest-900 font-bold">
              <KeyRound className="w-5 h-5 text-citrus-600" /> Verify Mobile OTP
            </div>
            {testOtpHint && (
              <p className="text-xs bg-forest-50 p-3 rounded-xl text-forest-900 font-mono">
                Staging Test OTP: <strong>{testOtpHint}</strong>
              </p>
            )}
            <input required value={otpCode} onChange={(e) => setOtpCode(e.target.value)} placeholder="Enter 6-digit OTP" className="w-full px-3.5 py-3 rounded-xl border text-sm font-mono tracking-widest text-center" />
            <button type="submit" disabled={submitting} className="w-full py-3 rounded-full bg-forest-900 text-cream-50 font-bold text-xs">
              Verify OTP
            </button>
          </form>
        )}
      </div>
    </PhoneShell>
  );
}

export function DeliveryPhoneApp() {
  const { user, loading, logout, hasRole } = useAuth();
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState('orders'); // orders | payouts | shift | profile
  const [qrInputs, setQrInputs] = useState({});
  const [expandedOrder, setExpandedOrder] = useState({});
  const [mapOpen, setMapOpen] = useState({});
  const [scannerAssignmentId, setScannerAssignmentId] = useState(null);
  const [cameraActive, setCameraActive] = useState(false);

  // Real Duty / Working Hours Shift Timer (persisted per day in localStorage)
  const todayKey = `verdora_shift_${new Date().toISOString().slice(0, 10)}`;
  const [onDuty, setOnDuty] = useState(() => {
    try {
      return localStorage.getItem('verdora_on_duty') !== 'false';
    } catch {
      return true;
    }
  });
  const [shiftSeconds, setShiftSeconds] = useState(() => {
    try {
      return Number(localStorage.getItem(todayKey) || '0');
    } catch {
      return 0;
    }
  });

  useEffect(() => {
    if (!onDuty) return;
    const id = setInterval(() => {
      setShiftSeconds((s) => {
        const next = s + 1;
        try {
          localStorage.setItem(todayKey, String(next));
        } catch {
          // ignore
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [onDuty, todayKey]);

  const toggleDuty = () => {
    const next = !onDuty;
    setOnDuty(next);
    try {
      localStorage.setItem('verdora_on_duty', String(next));
    } catch {
      // ignore
    }
    showToast(next ? 'You are now ON DUTY for Hyderabad deliveries' : 'Shift paused — You are OFF DUTY', next ? 'success' : 'info');
  };

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);

  const isPartner = Boolean(user && hasRole('DELIVERY_PARTNER'));

  const { data, refetch, error } = useQuery({
    queryKey: ['dp-phone-assignments'],
    queryFn: () => apiRequest('/delivery/my-assignments'),
    enabled: isPartner,
    refetchInterval: 5000,
  });

  useOrderSync({
    enabled: isPartner,
    onEvent: (evt) => {
      refetch();
      if (evt?.event === 'order_assigned') {
        showToast(`New delivery assigned: ${evt.order_number}`, 'success');
      }
    },
  });

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!cameraActive || !scannerAssignmentId) return;
    let rafId = null;
    let cancelled = false;

    const scanFrame = () => {
      if (cancelled) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imageData.data, imageData.width, imageData.height);
        if (code && code.data) {
          const scanned = code.data.trim().toUpperCase();
          setQrInputs((prev) => ({ ...prev, [scannerAssignmentId]: scanned }));
          stopCamera();
          setScannerAssignmentId(null);
          showToast(`QR Scanned: ${scanned}`);
          return;
        }
      }
      rafId = requestAnimationFrame(scanFrame);
    };

    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: 'environment' } })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play();
        }
        rafId = requestAnimationFrame(scanFrame);
      })
      .catch(() => {
        showToast('Camera access unavailable. Use "Upload QR Image" instead.', 'info');
        setCameraActive(false);
      });

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      stopCamera();
    };
  }, [cameraActive, scannerAssignmentId, showToast]);

  const handleQrImageUpload = (assignmentId, file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imageData.data, imageData.width, imageData.height);
        if (code && code.data) {
          const decoded = code.data.trim().toUpperCase();
          setQrInputs((prev) => ({ ...prev, [assignmentId]: decoded }));
          showToast(`QR Decoded from Image: ${decoded}`);
          setScannerAssignmentId(null);
        } else {
          showToast('Could not detect a valid QR code in that image. Try a clearer crop.', 'error');
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  if (loading) return <PhoneShell><div className="p-8 text-center text-xs">Loading fleet session...</div></PhoneShell>;
  if (!isPartner) return <DeliveryAuthScreen />;

  const assignments = data?.items || [];
  const activeOrders = assignments.filter((a) => a.status !== 'DELIVERED');
  const deliveredOrders = assignments.filter((a) => a.status === 'DELIVERED');
  const totalCodToRemit = deliveredOrders
    .filter((a) => a.order.payment_method === 'COD' && a.cod_collected)
    .reduce((sum, a) => sum + Number(a.order.total_amount || 0), 0);
  const estimatedPayout = deliveredOrders.length * PAYOUT_PER_DELIVERY_INR;

  const updateStatus = async (assignmentId, status, extra = {}) => {
    try {
      await apiRequest(`/delivery/my-assignments/${assignmentId}/update`, {
        method: 'POST',
        body: JSON.stringify({ status, ...extra }),
      });
      showToast(`Order marked ${status.replace(/_/g, ' ')}`);
      refetch();
    } catch (err) {
      showToast(err.message || 'Update failed', 'error');
    }
  };

  const dutyButton = (
    <button
      onClick={toggleDuty}
      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold transition ${
        onDuty ? 'bg-citrus-400 text-forest-950' : 'bg-charcoal-700 text-sage-200'
      }`}
    >
      <Power className="w-3 h-3" /> {onDuty ? 'ON DUTY' : 'OFFLINE'}
    </button>
  );

  const navItems = [
    { id: 'orders', label: 'Orders', icon: Package },
    { id: 'payouts', label: 'Payouts', icon: Wallet },
    { id: 'shift', label: 'Shift', icon: Clock },
    { id: 'profile', label: 'Profile', icon: User },
  ];

  const bottomNav = navItems.map((item) => {
    const Icon = item.icon;
    const active = activeTab === item.id;
    return (
      <button
        key={item.id}
        onClick={() => setActiveTab(item.id)}
        className={`flex flex-col items-center justify-center py-1.5 rounded-2xl transition ${
          active ? 'bg-forest-900 text-citrus-400 font-bold' : 'text-charcoal-700 hover:bg-cream-100'
        }`}
      >
        <Icon className="w-4 h-4" />
        <span className="text-[10px] mt-0.5">{item.label}</span>
      </button>
    );
  });

  return (
    <PhoneShell bottomNav={bottomNav} rightSlot={dutyButton}>
      <div className="p-4 space-y-4">
        {/* Mini Live Summary Strip */}
        <div className="grid grid-cols-3 gap-2">
          <div className="p-2.5 rounded-2xl bg-forest-900 text-cream-50 text-center">
            <p className="text-[10px] text-sage-300">Active</p>
            <p className="text-base font-bold text-citrus-400">{activeOrders.length}</p>
          </div>
          <div className="p-2.5 rounded-2xl bg-white border border-forest-900/10 text-center">
            <p className="text-[10px] text-charcoal-700">Delivered</p>
            <p className="text-base font-bold text-forest-900">{deliveredOrders.length}</p>
          </div>
          <div className="p-2.5 rounded-2xl bg-white border border-forest-900/10 text-center">
            <p className="text-[10px] text-charcoal-700">Shift Time</p>
            <p className="text-xs font-mono font-bold text-forest-950 mt-1">{formatDuration(shiftSeconds)}</p>
          </div>
        </div>

        {error && (
          <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            {error.message}
          </div>
        )}

        {/* TAB 1: ORDERS */}
        {activeTab === 'orders' && (
          <div className="space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-forest-950">Assigned Deliveries</h2>
              <span className="text-[10px] font-bold text-forest-700 bg-forest-100 px-2 py-0.5 rounded-full">
                Auto-sync 5s
              </span>
            </div>

            {assignments.length === 0 ? (
              <div className="p-8 text-center bg-white rounded-3xl border border-forest-900/10 text-xs text-charcoal-700">
                No deliveries assigned yet. Orders forwarded by the Owner will appear here automatically.
              </div>
            ) : (
              assignments.map((a) => {
                const addr = a.order.shipping_address || {};
                const fullAddr = `${addr.line1 || ''}, ${addr.city || 'Hyderabad'} - ${addr.postal_code || ''}`;
                const mapsQuery = encodeURIComponent(fullAddr);
                const isExpanded = Boolean(expandedOrder[a.assignment_id]);
                const isMapShown = Boolean(mapOpen[a.assignment_id]);

                return (
                  <div key={a.assignment_id} className="p-4 rounded-3xl bg-white border border-forest-900/10 shadow-sm space-y-3">
                    <div className="flex justify-between items-start gap-2">
                      <div>
                        <span className="font-mono text-xs font-bold text-forest-950">{a.order.order_number}</span>
                        <p className="text-[10px] font-mono text-charcoal-700">Ordered: {formatDateTimeIST(a.order.created_at)}</p>
                        {a.assigned_at && (
                          <p className="text-[10px] font-mono text-forest-700">Assigned: {formatDateTimeIST(a.assigned_at)}</p>
                        )}
                        {a.delivered_at && (
                          <p className="text-[10px] font-mono text-emerald-700 font-bold">Delivered: {formatDateTimeIST(a.delivered_at)}</p>
                        )}
                      </div>
                      <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                        a.status === 'DELIVERED' ? 'bg-emerald-100 text-emerald-800' : 'bg-citrus-400/25 text-forest-950'
                      }`}>
                        {a.status}
                      </span>
                    </div>

                    {/* Buyer Info & Address */}
                    <div className="text-xs space-y-1.5 bg-cream-50 p-3 rounded-2xl border border-forest-900/5">
                      <p className="font-bold text-forest-950">{addr.recipient_name}</p>
                      <p className="text-charcoal-700 flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-forest-700 shrink-0 mt-0.5" />
                        <span>{fullAddr}</span>
                      </p>
                      <p className="font-bold text-forest-900 pt-1">
                        {a.order.payment_method} • {formatINR(a.order.total_amount)}
                      </p>
                    </div>

                    {/* Quick Call / Navigate / Map Actions */}
                    <div className="grid grid-cols-3 gap-1.5">
                      <a
                        href={`tel:${addr.recipient_phone || ''}`}
                        className="py-2 rounded-xl bg-emerald-50 text-emerald-800 text-[11px] font-bold flex items-center justify-center gap-1 border border-emerald-200"
                      >
                        <Phone className="w-3 h-3" /> Call Buyer
                      </a>
                      <a
                        href={`tel:${HUB_PHONE}`}
                        className="py-2 rounded-xl bg-cream-100 text-forest-900 text-[11px] font-bold flex items-center justify-center gap-1 border border-forest-900/10"
                      >
                        <Store className="w-3 h-3" /> Call Hub
                      </a>
                      <button
                        type="button"
                        onClick={() => setMapOpen((prev) => ({ ...prev, [a.assignment_id]: !isMapShown }))}
                        className="py-2 rounded-xl bg-forest-900 text-cream-50 text-[11px] font-bold flex items-center justify-center gap-1"
                      >
                        <Navigation className="w-3 h-3 text-citrus-400" /> {isMapShown ? 'Hide Map' : 'Map'}
                      </button>
                    </div>

                    {/* Interactive Hyderabad Map Preview */}
                    {isMapShown && (
                      <div className="rounded-2xl overflow-hidden border border-forest-900/15 space-y-2 bg-cream-50 p-2">
                        <iframe
                          title={`Map for ${a.order.order_number}`}
                          src={`https://maps.google.com/maps?q=${mapsQuery}&t=&z=14&ie=UTF8&iwloc=&output=embed`}
                          className="w-full h-40 rounded-xl border-0"
                          loading="lazy"
                        />
                        <div className="flex gap-2">
                          <a
                            href={`https://www.google.com/maps/dir/?api=1&destination=${mapsQuery}`}
                            target="_blank"
                            rel="noreferrer"
                            className="flex-1 py-2 rounded-xl bg-forest-900 text-cream-50 text-[11px] font-bold text-center"
                          >
                            Start Google Maps Navigation →
                          </a>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(fullAddr).catch(() => {});
                              showToast('Address copied');
                            }}
                            className="px-3 py-2 rounded-xl bg-white border text-forest-900"
                            title="Copy address"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Expandable Order Items */}
                    <button
                      type="button"
                      onClick={() => setExpandedOrder((prev) => ({ ...prev, [a.assignment_id]: !isExpanded }))}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-cream-100/70 text-[11px] font-bold text-forest-900"
                    >
                      <span>Order Items ({a.order.items?.length || 0})</span>
                      {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                    {isExpanded && (
                      <div className="px-3 py-2 rounded-xl bg-cream-50 text-[11px] space-y-1 border border-forest-900/5">
                        {(a.order.items || []).map((it) => (
                          <div key={it.id} className="flex justify-between">
                            <span>{it.product_name} ({it.product_unit}) × {it.quantity}</span>
                            <span className="font-bold">{formatINR(it.line_total)}</span>
                          </div>
                        ))}
                        {a.order.delivery_instructions && (
                          <p className="text-amber-800 pt-1 border-t border-forest-900/5">
                            Note: {a.order.delivery_instructions}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Delivery Step Actions */}
                    {a.status !== 'DELIVERED' && (
                      <div className="space-y-2 pt-1">
                        {a.status === 'ASSIGNED' && (
                          <button
                            onClick={() => updateStatus(a.assignment_id, 'ACCEPTED')}
                            className="w-full py-2.5 rounded-full bg-forest-900 text-cream-50 text-xs font-bold"
                          >
                            1. Accept Assigned Order
                          </button>
                        )}
                        {a.status === 'ACCEPTED' && (
                          <button
                            onClick={() => updateStatus(a.assignment_id, 'PICKED_UP')}
                            className="w-full py-2.5 rounded-full bg-forest-800 text-cream-50 text-xs font-bold"
                          >
                            2. Confirm Order Picked Up
                          </button>
                        )}
                        {a.status === 'PICKED_UP' && (
                          <button
                            onClick={() => updateStatus(a.assignment_id, 'OUT_FOR_DELIVERY')}
                            className="w-full py-2.5 rounded-full bg-forest-700 text-cream-50 text-xs font-bold"
                          >
                            3. Start Delivery to Buyer Location
                          </button>
                        )}
                        {a.status === 'OUT_FOR_DELIVERY' && (
                          <div className="p-3 rounded-2xl bg-forest-50 border border-forest-900/15 space-y-2.5">
                            <label className="text-[11px] font-bold text-forest-950 flex items-center gap-1">
                              <QrCode className="w-3.5 h-3.5 text-forest-800" /> Scan or Upload Buyer Order QR Code
                            </label>
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setScannerAssignmentId(a.assignment_id);
                                  setCameraActive(true);
                                }}
                                className="py-2 px-3 rounded-xl bg-forest-900 text-cream-50 text-[11px] font-bold flex items-center justify-center gap-1.5"
                              >
                                <Camera className="w-3.5 h-3.5 text-citrus-400" /> Open Scanner
                              </button>
                              <label className="py-2 px-3 rounded-xl bg-white border border-forest-900/20 text-forest-950 text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer">
                                <ImageIcon className="w-3.5 h-3.5 text-forest-700" /> Upload QR Image
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) => handleQrImageUpload(a.assignment_id, e.target.files?.[0])}
                                />
                              </label>
                            </div>
                            <input
                              type="text"
                              value={qrInputs[a.assignment_id] || ''}
                              onChange={(e) => setQrInputs({ ...qrInputs, [a.assignment_id]: e.target.value })}
                              placeholder="VRD-QR-..."
                              className="w-full px-3 py-2 rounded-xl border bg-white text-xs font-mono uppercase"
                            />
                            <button
                              onClick={() =>
                                updateStatus(a.assignment_id, 'DELIVERED', {
                                  qr_token: qrInputs[a.assignment_id] || '',
                                  cod_collected: a.order.payment_method === 'COD',
                                })
                              }
                              className="w-full py-2.5 rounded-full bg-citrus-400 text-forest-950 text-xs font-bold flex items-center justify-center gap-1.5"
                            >
                              <CheckCircle2 className="w-4 h-4" /> Verify QR & Complete Delivery
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* TAB 2: PAYOUTS */}
        {activeTab === 'payouts' && (
          <div className="space-y-4">
            <h2 className="font-display text-lg font-bold text-forest-950">Earnings & COD Summary</h2>
            <div className="p-5 rounded-3xl bg-forest-950 text-cream-50 space-y-1">
              <p className="text-xs text-sage-300">Estimated Partner Payout (₹{PAYOUT_PER_DELIVERY_INR}/drop)</p>
              <p className="text-3xl font-bold text-citrus-400">{formatINR(estimatedPayout)}</p>
              <p className="text-[11px] text-sage-200">{deliveredOrders.length} QR-verified deliveries completed</p>
            </div>
            <div className="p-4 rounded-2xl bg-white border border-forest-900/10 flex justify-between items-center text-xs">
              <div>
                <p className="font-bold text-forest-950">COD Cash to Remit to Hub</p>
                <p className="text-charcoal-700">Hand over collected cash at Jubilee Hills Hub</p>
              </div>
              <span className="font-bold text-sm text-amber-800">{formatINR(totalCodToRemit)}</span>
            </div>
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase text-forest-700">Completed Drops</p>
              {deliveredOrders.length === 0 ? (
                <p className="text-xs text-charcoal-700 bg-white p-4 rounded-2xl border">No completed deliveries yet.</p>
              ) : (
                deliveredOrders.map((d) => (
                  <div key={d.assignment_id} className="p-3.5 rounded-2xl bg-white border border-forest-900/10 flex justify-between text-xs">
                    <div>
                      <p className="font-mono font-bold">{d.order.order_number}</p>
                      <p className="text-charcoal-700">{d.order.payment_method} • {formatINR(d.order.total_amount)}</p>
                    </div>
                    <span className="font-bold text-emerald-700">+{formatINR(PAYOUT_PER_DELIVERY_INR)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* TAB 3: WORKING HOURS & SHIFT */}
        {activeTab === 'shift' && (
          <div className="space-y-4">
            <h2 className="font-display text-lg font-bold text-forest-950">Working Hours & Hub Info</h2>
            <div className="p-5 rounded-3xl bg-white border border-forest-900/10 text-center space-y-3">
              <p className="text-xs uppercase font-bold text-forest-700">Today’s Active Shift Time</p>
              <p className="font-mono text-4xl font-bold text-forest-950">{formatDuration(shiftSeconds)}</p>
              <button
                onClick={toggleDuty}
                className={`w-full py-3 rounded-full text-xs font-bold transition ${
                  onDuty ? 'bg-red-50 text-red-700 border border-red-200' : 'bg-forest-900 text-cream-50'
                }`}
              >
                {onDuty ? 'Pause Shift (Go Offline)' : 'Start / Resume Shift (Go On Duty)'}
              </button>
            </div>
            <div className="p-4 rounded-2xl bg-white border border-forest-900/10 space-y-2 text-xs">
              <p className="font-bold text-forest-950 flex items-center gap-1.5"><Store className="w-4 h-4 text-forest-700" /> Assigned Dispatch Hub</p>
              <p className="text-charcoal-700">{HUB_ADDRESS}</p>
              <a
                href={`tel:${HUB_PHONE}`}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-forest-900 text-cream-50 font-bold text-[11px]"
              >
                <Phone className="w-3 h-3 text-citrus-400" /> Call Hub Manager
              </a>
            </div>
          </div>
        )}

        {/* TAB 4: PROFILE */}
        {activeTab === 'profile' && (
          <div className="space-y-4">
            <h2 className="font-display text-lg font-bold text-forest-950">Partner Profile</h2>
            <div className="p-5 rounded-3xl bg-white border border-forest-900/10 space-y-3 text-xs">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-forest-900 text-citrus-400 flex items-center justify-center font-bold text-lg">
                  {user.full_name?.[0]}
                </div>
                <div>
                  <p className="font-bold text-sm text-forest-950">{user.full_name}</p>
                  <p className="text-charcoal-700">{user.email}</p>
                </div>
              </div>
              <div className="pt-2 border-t border-forest-900/10 space-y-1.5">
                <p className="flex items-center gap-1.5 text-emerald-700 font-bold">
                  <ShieldCheck className="w-4 h-4" /> Verified Hyderabad Delivery Partner
                </p>
                <p className="text-charcoal-700">Mobile: {user.mobile || '—'}</p>
                <p className="text-charcoal-700">Completed Drops: <strong>{deliveredOrders.length}</strong></p>
              </div>
              <button
                onClick={logout}
                className="w-full py-2.5 rounded-full bg-red-50 text-red-700 font-bold flex items-center justify-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" /> Sign Out of Fleet App
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Camera QR Scanner Modal */}
      {scannerAssignmentId && cameraActive && (
        <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-4 max-w-sm w-full space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold text-forest-950 flex items-center gap-1.5">
                <Camera className="w-4 h-4 text-forest-800" /> Point Camera at Buyer QR
              </p>
              <button
                onClick={() => {
                  stopCamera();
                  setScannerAssignmentId(null);
                }}
                className="p-1.5 rounded-full bg-cream-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <video ref={videoRef} className="w-full rounded-2xl bg-black aspect-square object-cover" muted playsInline />
            <canvas ref={canvasRef} className="hidden" />
          </div>
        </div>
      )}
    </PhoneShell>
  );
}
