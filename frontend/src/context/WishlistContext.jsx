import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { apiRequest } from '@/lib/api';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

const WishlistContext = createContext({
  items: [],
  isWishlisted: () => false,
  toggleWishlist: async () => {},
});

export function WishlistProvider({ children }) {
  const { user, hasRole } = useAuth();
  const { showToast } = useToast();
  const [items, setItems] = useState([]);
  const isCustomer = Boolean(user && hasRole('CUSTOMER'));

  const refreshWishlist = useCallback(async () => {
    if (!isCustomer) {
      setItems([]);
      return;
    }
    try {
      const res = await apiRequest('/wishlist');
      setItems(res.items || []);
    } catch {
      setItems([]);
    }
  }, [isCustomer]);

  useEffect(() => {
    refreshWishlist();
  }, [refreshWishlist]);

  const isWishlisted = (productId) => items.some((p) => p.id === productId);

  const toggleWishlist = async (productId) => {
    if (!isCustomer) {
      showToast('Please sign in with a buyer account to save wishlist items.', 'info');
      return;
    }
    try {
      if (isWishlisted(productId)) {
        await apiRequest(`/wishlist/${productId}`, { method: 'DELETE' });
        setItems((prev) => prev.filter((p) => p.id !== productId));
        showToast('Removed from wishlist', 'info');
      } else {
        await apiRequest(`/wishlist/${productId}`, { method: 'POST' });
        await refreshWishlist();
        showToast('Saved to wishlist');
      }
    } catch (err) {
      showToast(err.message || 'Could not update wishlist', 'error');
    }
  };

  return (
    <WishlistContext.Provider value={{ items, isWishlisted, toggleWishlist, refreshWishlist }}>
      {children}
    </WishlistContext.Provider>
  );
}

export const useWishlist = () => useContext(WishlistContext);
