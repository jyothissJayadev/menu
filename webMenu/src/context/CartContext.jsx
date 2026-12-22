// webMenu/src/context/CartContext.jsx
import React, { useState, useEffect, useCallback } from "react";
import { API_BASE_URL, fetchMenu } from "../api";

import { CartContext } from "./useCart";

const CART_STORAGE_KEY = "lavino_cart";
const CUSTOMER_STORAGE_KEY = "lavino_customer";

function menuImage(value) {
  const image = typeof value === "string" ? value.trim() : "";
  if (/^(file|content|blob|data|ph|assets-library):/i.test(image)) return "";
  if (image.startsWith("/uploads/") && /^https?:\/\//i.test(API_BASE_URL)) {
    return new URL(image, API_BASE_URL).href;
  }
  return image;
}

export const CartProvider = ({ children }) => {
  // Load persisted cart from localStorage
  const [cart, setCart] = useState(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      return saved ? JSON.parse(saved).map((item) => ({ ...item, image: menuImage(item.image) })) : [];
    } catch {
      return [];
    }
  });

  // Load persisted customer details (name, phone, etc.) from localStorage
  const [customerDetails, setCustomerDetails] = useState(() => {
    try {
      const saved = localStorage.getItem(CUSTOMER_STORAGE_KEY);
      return saved
        ? JSON.parse(saved)
        : { name: "", phone: "", table: "Takeaway", notes: "" };
    } catch {
      return { name: "", phone: "", table: "Takeaway", notes: "" };
    }
  });

  const [categories, setCategories] = useState([]);
  const [menuItems, setMenuItems] = useState([]);
  const [loading, setLoading] = useState(true);

  // Sync cart to localStorage whenever it changes
  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch (err) {
      console.warn("Error saving cart to localStorage:", err);
    }
  }, [cart]);

  // Sync customer details to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(CUSTOMER_STORAGE_KEY, JSON.stringify(customerDetails));
    } catch (err) {
      console.warn("Error saving customer details to localStorage:", err);
    }
  }, [customerDetails]);

  // Fetch the Lavino menu from the backend
  const loadData = useCallback(async () => {
    try {
      const menuData = await fetchMenu();
      if (menuData) {
        if (Array.isArray(menuData.categories)) {
          setCategories(
            menuData.categories.map((c) => ({
              id: c._id,
              name: c.name,
              position: c.position || 0,
            }))
          );
        }
        if (Array.isArray(menuData.allItems)) {
          setMenuItems(
            menuData.allItems.map((i) => {
              const previews = Array.isArray(i.previewImageUrls) ? i.previewImageUrls : [];
              const gallery = [...new Set([i.image, ...previews].map(menuImage).filter(Boolean))];
              const customWeights = i.customWeights || [];
              const variants = (i.variants || []).filter(v => !customWeights.some(c => c.weight === v.weight));
              const hasOffer = variants.length === 0 && Boolean(i.offer) && Boolean(i.offerPrice);
              return {
                id: i._id,
                categoryId: String(i.categoryId),
                name: i.name,
                description: i.description,
                price: hasOffer ? i.offerPrice : i.price,
                originalPrice: hasOffer ? i.price : null,
                image: gallery[0] || "",
                previewImageUrls: gallery,
                stock: i.stock,
                bakingStock: i.bakingStock,
                isBestseller: hasOffer,
                variants,
                customWeights,
              };
            })
          );
        }
      }
    } catch (err) {
      console.warn("Error loading menu data:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();

    // Re-sync menu data periodically every 15s and on window focus so any updates from staff app sync immediately
    const interval = setInterval(loadData, 15000);
    window.addEventListener("focus", loadData);

    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", loadData);
    };
  }, [loadData]);

  const addToCart = (item, selectedVariant = null, quantity = 1) => {
    const qty = Math.max(1, Number(quantity) || 1);
    const variantWeight = selectedVariant ? selectedVariant.weight : "";
    const variantPrice = selectedVariant
      ? (selectedVariant.offerPrice || selectedVariant.price)
      : item.price;
    const cartItemId = selectedVariant
      ? `${item.id}_${selectedVariant.weight}`
      : item.id;

    setCart((prev) => {
      const existing = prev.find((i) => i.id === cartItemId);
      if (existing) {
        const newQty = Math.min(5, existing.quantity + qty);
        return prev.map((i) =>
          i.id === cartItemId ? { ...i, quantity: newQty } : i
        );
      }
      return [
        ...prev,
        {
          ...item,
          id: cartItemId,
          originalItemId: item.id,
          selectedVariant: selectedVariant || null,
          variant: variantWeight,
          price: variantPrice,
          quantity: Math.min(5, qty),
        },
      ];
    });
  };

  const setItemQuantity = (item, selectedVariant = null, exactQty = 1) => {
    const variantWeight = selectedVariant ? selectedVariant.weight : "";
    const variantPrice = selectedVariant
      ? (selectedVariant.offerPrice || selectedVariant.price)
      : item.price;
    const cartItemId = selectedVariant
      ? `${item.id}_${selectedVariant.weight}`
      : item.id;

    setCart((prev) => {
      if (exactQty <= 0) {
        return prev.filter((i) => i.id !== cartItemId);
      }
      const clampedQty = Math.min(5, exactQty);
      const existing = prev.find((i) => i.id === cartItemId);
      if (existing) {
        return prev.map((i) =>
          i.id === cartItemId ? { ...i, quantity: clampedQty } : i
        );
      }
      return [
        ...prev,
        {
          ...item,
          id: cartItemId,
          originalItemId: item.id,
          selectedVariant: selectedVariant || null,
          variant: variantWeight,
          price: variantPrice,
          quantity: clampedQty,
        },
      ];
    });
  };

  const updateQuantity = (itemId, delta) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.id === itemId) {
            const newQty = item.quantity + delta;
            if (newQty <= 0) return null; // Deselected/removed from cart
            return { ...item, quantity: Math.min(5, newQty) }; // Max 5
          }
          return item;
        })
        .filter(Boolean)
    );
  };

  const removeFromCart = (itemId) => {
    setCart((prev) => prev.filter((i) => i.id !== itemId));
  };

  const clearCart = () => {
    setCart([]);
    setCustomerDetails((prev) => {
      const next = { ...prev, notes: "" };
      try {
        localStorage.setItem(CUSTOMER_STORAGE_KEY, JSON.stringify(next));
      } catch (err) {
        console.warn("Error updating customer details in localStorage:", err);
      }
      return next;
    });
    try {
      localStorage.removeItem(CART_STORAGE_KEY);
    } catch (err) {
      console.warn("Error clearing cart from localStorage:", err);
    }
  };

  const cartTotal = cart.reduce((acc, item) => acc + item.price * item.quantity, 0);
  const cartCount = cart.reduce((acc, item) => acc + item.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        categories,
        menuItems,
        loading,
        refreshMenu: loadData,
        cart,
        addToCart,
        setItemQuantity,
        updateQuantity,
        removeFromCart,
        clearCart,
        cartTotal,
        cartCount,
        customerDetails,
        setCustomerDetails,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};
