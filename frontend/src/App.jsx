import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { ToastProvider } from '@/context/ToastContext';
import { CartProvider } from '@/context/CartContext';
import { WishlistProvider } from '@/context/WishlistContext';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { VerdoraAssistant } from '@/components/VerdoraAssistant';
import { HomePage } from '@/pages/HomePage';
import { ProductsPage } from '@/pages/ProductsPage';
import { ProductDetailPage } from '@/pages/ProductDetailPage';
import { LoginPage } from '@/pages/LoginPage';
import { RegisterPage } from '@/pages/RegisterPage';
import { CartPage } from '@/pages/CartPage';
import { CheckoutPage } from '@/pages/CheckoutPage';
import { OrdersPage, OrderDetailPage } from '@/pages/OrdersPage';
import { ProfilePage } from '@/pages/ProfilePage';
import { OffersPage, AboutPage, ContactPage, PrivacyPage, TermsPage } from '@/pages/StaticPages';
import { AdminCommandApp } from '@/pages/AdminCommandApp';
import { DeliveryPhoneApp } from '@/pages/DeliveryPhoneApp';

const PORTAL_MODE = import.meta.env.VITE_PORTAL_MODE || 'buyer';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

function RequireRole({ roles, children }) {
  const { user, loading, hasRole } = useAuth();
  if (loading) return <div className="p-12 text-center text-sm">Loading session...</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (!hasRole(...roles)) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-3">
        <h1 className="font-display text-3xl font-bold text-red-700">403 — Access Restricted</h1>
        <p className="text-sm text-charcoal-700">Your account role does not have permission to access this page.</p>
      </div>
    );
  }
  return <>{children}</>;
}

function BuyerRoutes() {
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/products" element={<ProductsPage />} />
          <Route path="/products/:slug" element={<ProductDetailPage />} />
          <Route path="/offers" element={<OffersPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />

          <Route path="/cart" element={<CartPage />} />
          <Route path="/checkout" element={<RequireRole roles={['CUSTOMER']}><CheckoutPage /></RequireRole>} />
          <Route path="/orders" element={<RequireRole roles={['CUSTOMER']}><OrdersPage /></RequireRole>} />
          <Route path="/orders/:orderId" element={<RequireRole roles={['CUSTOMER']}><OrderDetailPage /></RequireRole>} />
          <Route path="/addresses" element={<RequireRole roles={['CUSTOMER']}><ProfilePage /></RequireRole>} />
          <Route path="/profile" element={<RequireRole roles={['CUSTOMER']}><ProfilePage /></RequireRole>} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <Footer />
      <VerdoraAssistant />
    </div>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <CartProvider>
            <WishlistProvider>
              <BrowserRouter>
                {PORTAL_MODE === 'admin' ? (
                  <AdminCommandApp />
                ) : PORTAL_MODE === 'delivery' ? (
                  <DeliveryPhoneApp />
                ) : (
                  <BuyerRoutes />
                )}
              </BrowserRouter>
            </WishlistProvider>
          </CartProvider>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}

export default App;
