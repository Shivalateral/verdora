import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { apiRequest } from '@/lib/api';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

const CartContext = createContext(undefined);

export function CartProvider({ children }) {
  const { user, hasRole } = useAuth();
  const { showToast } = useToast();
  const [cart, setCart] = useState(null);
  const [loading, setLoading] = useState(false);

  const isCustomer = Boolean(user && hasRole('CUSTOMER'));

  const refreshCart = useCallback(async () => {
    if (!isCustomer) {
      setCart(null);
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest('/cart');
      setCart(res.cart);
    } catch {
      setCart(null);
    } finally {
      setLoading(false);
    }
  }, [isCustomer]);

  useEffect(() => {
    refreshCart();
  }, [refreshCart]);

  const addToCart = async (productId, quantity = 1) => {
    if (!isCustomer) {
      showToast('Please sign in with a buyer account to add items to your basket.', 'info');
      return;
    }
    try {
      const res = await apiRequest('/cart/items', {
        method: 'POST',
        body: JSON.stringify({ product_id: productId, quantity }),
      });
      setCart(res.cart);
      showToast('Added to your Verdora basket');
    } catch (err) {
      showToast(err.message || 'Could not add item', 'error');
    }
  };

  const updateQuantity = async (productId, quantity) => {
    try {
      const res = await apiRequest(`/cart/items/${productId}`, {
        method: 'PATCH',
        body: JSON.stringify({ quantity }),
      });
      setCart(res.cart);
    } catch (err) {
      showToast(err.message || 'Could not update quantity', 'error');
    }
  };

  const removeItem = async (productId) => {
    try {
      const res = await apiRequest(`/cart/items/${productId}`, {
        method: 'DELETE',
      });
      setCart(res.cart);
      showToast('Item removed from basket', 'info');
    } catch (err) {
      showToast(err.message || 'Could not remove item', 'error');
    }
  };

  const clearCart = async () => {
    try {
      const res = await apiRequest('/cart', { method: 'DELETE' });
      setCart(res.cart);
    } catch {
      // ignore
    }
  };

  return (
    <CartContext.Provider value={{ cart, loading, refreshCart, addToCart, updateQuantity, removeItem, clearCart }}>
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
