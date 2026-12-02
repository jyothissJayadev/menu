// webMenu/src/components/ItemDetailModal.jsx
import React, { useState, useEffect } from "react";
import { X, Plus, Minus, ShoppingBag, Sparkles, Check, Gift } from "lucide-react";
import { useCart } from "../context/CartContext";

export const ItemDetailModal = ({ item, isOpen, onClose, categories = [] }) => {
  const { cart, setItemQuantity, removeFromCart } = useCart();

  const hasVariants = Boolean(item && Array.isArray(item.variants) && item.variants.length > 0);

  const [selectedVariantIndex, setSelectedVariantIndex] = useState(0);
  const [quantity, setQuantity] = useState(() => {
    if (!item) return 1;
    const initialVariant = hasVariants ? item.variants[0] : null;
    const initialCartId = initialVariant ? `${item.id}_${initialVariant.weight}` : item.id;
    const existing = cart.find((c) => c.id === initialCartId);
    return existing ? existing.quantity : 1;
  });
  const [addedAnimation, setAddedAnimation] = useState(false);

  const currentVariant = hasVariants ? item.variants[selectedVariantIndex] : null;
  const currentPrice = currentVariant
    ? (currentVariant.offerPrice || currentVariant.price)
    : item ? item.price : 0;

  const cartItemId = item
    ? currentVariant
      ? `${item.id}_${currentVariant.weight}`
      : item.id
    : "";

  const existingInCart = cart.find((c) => c.id === cartItemId);

  // Lock body scroll when open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "unset";
    }
    return () => {
      document.body.style.overflow = "unset";
    };
  }, [isOpen]);

  // Handle ESC key to close
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !item) return null;

  const categoryObj = categories.find((c) => String(c.id) === String(item.categoryId));
  const categoryName = categoryObj ? categoryObj.name : "Cake Special";

  const handleSelectVariant = (idx) => {
    setSelectedVariantIndex(idx);
    const nextVariant = item.variants[idx] || null;
    const nextCartId = nextVariant ? `${item.id}_${nextVariant.weight}` : item.id;
    const nextExisting = cart.find((c) => c.id === nextCartId);
    setQuantity(nextExisting ? nextExisting.quantity : 1);
    setAddedAnimation(false);
  };

  const handleDecrease = () => {
    setQuantity((prev) => {
      const next = Math.max(0, prev - 1);
      if (next === 0 && existingInCart) {
        removeFromCart(cartItemId);
      }
      return next;
    });
  };

  const handleIncrease = () => {
    setQuantity((prev) => Math.min(5, prev + 1));
  };

  const handleAddToCart = () => {
    if (quantity === 0) {
      if (existingInCart) {
        removeFromCart(cartItemId);
      }
      onClose();
      return;
    }

    setItemQuantity(item, currentVariant, quantity);

    setAddedAnimation(true);
    setTimeout(() => {
      setAddedAnimation(false);
      onClose();
    }, 400);
  };

  const totalPrice = currentPrice * quantity;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-foreground/60 backdrop-blur-xs transition-opacity animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="relative bg-white w-full max-w-lg rounded-t-3xl sm:rounded-3xl border border-divider-light shadow-[0_12px_32px_rgba(26,16,43,0.22)] overflow-hidden flex flex-col max-h-[92vh] sm:max-h-[90vh] animate-in slide-in-from-bottom-6 sm:zoom-in-95"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Floating Close Button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 z-20 w-9 h-9 rounded-full bg-foreground/45 hover:bg-foreground/65 backdrop-blur-md text-white flex items-center justify-center transition-all shadow-md cursor-pointer"
          title="Close"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Scrollable Container */}
        <div className="overflow-y-auto flex-1 overscroll-contain">
          {/* Large Cake Photo Header */}
          <div className="relative w-full h-64 sm:h-72 bg-primary-light flex items-center justify-center overflow-hidden">
            {item.image ? (
              <img
                src={item.image}
                alt={item.name}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="text-center p-8 flex flex-col items-center">
                <div className="w-20 h-20 rounded-2xl bg-white/80 border border-primary-border flex items-center justify-center mb-3 shadow-xs">
                  <Gift className="w-10 h-10 text-primary" />
                </div>
                <span className="text-xs text-primary-dark font-bold uppercase tracking-wider">{item.name}</span>
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-foreground/60 via-transparent to-transparent pointer-events-none" />

            {/* Badges on image */}
            <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between text-white">
              <span className="bg-primary/90 backdrop-blur-md text-white text-[11px] font-extrabold px-2.5 py-1 rounded-lg uppercase tracking-wider shadow">
                {categoryName}
              </span>
              {item.originalPrice && !currentVariant && (
                <span className="bg-danger text-white text-[11px] font-extrabold px-2.5 py-1 rounded-lg shadow-md flex items-center gap-1">
                  <Sparkles className="w-3 h-3" />
                  <span>SPECIAL OFFER</span>
                </span>
              )}
            </div>
          </div>

          {/* Details Content */}
          <div className="p-5 sm:p-6 space-y-4">
            {/* Title & Pricing */}
            <div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-foreground leading-tight">
                {item.name}
              </h2>
              <div className="flex items-baseline gap-2.5 mt-1.5">
                <span className="text-2xl font-black text-primary-dark">₹{currentPrice}</span>
                {item.originalPrice && !currentVariant && (
                  <span className="text-sm text-muted line-through">
                    ₹{item.originalPrice}
                  </span>
                )}
                {existingInCart && (
                  <span className="ml-auto text-xs font-bold text-[#047857] bg-[#ECFDF5] border border-[#A7F3D0] px-2.5 py-0.5 rounded-full">
                    {existingInCart.quantity} in cart
                  </span>
                )}
              </div>
            </div>

            {/* Description */}
            {item.description ? (
              <div className="bg-primary-soft border border-primary-border rounded-2xl p-3.5">
                <h3 className="text-xs font-extrabold text-primary-dark uppercase tracking-wider mb-1">
                  Cake Description &amp; Flavor
                </h3>
                <p className="text-sm text-secondary leading-relaxed font-normal">
                  {item.description}
                </p>
              </div>
            ) : null}

            {/* Weight / Size Variants Chips */}
            {hasVariants && (
              <div className="space-y-2 pt-1">
                <label className="text-xs font-extrabold text-foreground uppercase tracking-wider block">
                  Select Cake Weight / Size *
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {item.variants.map((v, idx) => {
                    const isSelected = selectedVariantIndex === idx;
                    const vPrice = v.offerPrice || v.price;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleSelectVariant(idx)}
                        className={`p-2.5 rounded-xl border text-center transition-all cursor-pointer ${
                          isSelected
                            ? "bg-primary text-white border-primary shadow-md font-extrabold scale-[1.02]"
                            : "bg-primary-soft/60 hover:bg-primary-light text-foreground border-primary-border font-bold"
                        }`}
                      >
                        <p className="text-xs">{v.weight}</p>
                        <p
                          className={`text-sm mt-0.5 ${
                            isSelected ? "text-primary-light" : "text-primary-dark font-extrabold"
                          }`}
                        >
                          ₹{vPrice}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Quantity Selector Section */}
            <div className="flex items-center justify-between pt-3 border-t border-divider-light">
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-secondary uppercase tracking-wider block">
                    Quantity
                  </span>
                  <span className="text-[10px] bg-primary-light text-primary-dark border border-primary-border font-extrabold px-1.5 py-0.5 rounded">
                    Max 5
                  </span>
                </div>
                <span className="text-xs font-semibold mt-0.5 block">
                  {quantity === 0 ? (
                    <span className="text-danger font-bold">Cake Deselected</span>
                  ) : (
                    <span className="text-primary-dark">
                      Subtotal: ₹{totalPrice} {quantity === 5 && <span className="text-muted font-normal">(Max limit)</span>}
                    </span>
                  )}
                </span>
              </div>

              <div className="flex items-center bg-surface-alt rounded-xl p-1 border border-divider">
                <button
                  type="button"
                  onClick={handleDecrease}
                  disabled={quantity === 0}
                  className={`w-9 h-9 rounded-lg shadow-xs flex items-center justify-center transition-all ${
                    quantity === 0
                      ? "bg-surface-alt text-disabled cursor-not-allowed"
                      : "bg-white text-primary-dark hover:bg-primary-soft active:scale-95 cursor-pointer"
                  }`}
                  title={quantity === 1 ? "Deselect cake" : "Decrease quantity"}
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className={`w-10 text-center font-black text-sm ${quantity === 0 ? "text-danger" : "text-foreground"}`}>
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={handleIncrease}
                  disabled={quantity >= 5}
                  className={`w-9 h-9 rounded-lg shadow-xs flex items-center justify-center transition-all ${
                    quantity >= 5
                      ? "bg-surface-alt text-disabled cursor-not-allowed"
                      : "bg-white text-primary-dark hover:bg-primary-soft active:scale-95 cursor-pointer"
                  }`}
                  title={quantity >= 5 ? "Maximum 5 cakes" : "Increase quantity"}
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Add To Cart Action */}
        <div className="p-4 sm:p-5 bg-white border-t border-divider-light shadow-[0_-4px_16px_rgba(26,16,43,0.06)] shrink-0">
          {item.available === false ? (
            <button
              type="button"
              disabled={true}
              className="w-full py-3.5 px-6 rounded-2xl font-bold text-sm bg-surface-alt text-muted border border-divider cursor-not-allowed flex items-center justify-center gap-2"
            >
              <span>Currently Sold Out / Unavailable</span>
            </button>
          ) : quantity === 0 ? (
            <button
              type="button"
              disabled={true}
              className="w-full py-3.5 px-6 rounded-2xl font-bold text-sm bg-surface-alt text-muted border border-divider cursor-not-allowed flex items-center justify-center gap-2"
            >
              <span>Cake Deselected • Select 1 to 5 to Add</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleAddToCart}
              className={`w-full py-3.5 px-6 rounded-2xl font-extrabold text-sm flex items-center justify-between shadow-lg transition-all active:scale-[0.98] cursor-pointer ${
                addedAnimation
                  ? "bg-success text-white shadow-success/30"
                  : "bg-primary hover:bg-primary-hover text-white shadow-primary/25"
              }`}
            >
              <div className="flex items-center gap-2">
                {addedAnimation ? (
                  <Check className="w-5 h-5 animate-bounce" />
                ) : (
                  <ShoppingBag className="w-5 h-5" />
                )}
                <span>
                  {addedAnimation
                    ? "Added to Cart!"
                    : existingInCart
                    ? `Update Cart (${quantity})`
                    : `Add ${quantity} to Cart`}
                </span>
              </div>
              <span className="text-base font-black">₹{totalPrice}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
