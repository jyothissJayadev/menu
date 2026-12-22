import { CakePreview } from "./CakePreview";
// webMenu/src/components/ItemDetailModal.jsx
import React, { useState, useEffect } from "react";
import { X, Plus, Minus, ShoppingBag, Check, CakeSlice } from "lucide-react";
import { PickupStatus } from "./PickupStatus";
import { useCart } from "../context/useCart";

export const ItemDetailModal = ({ item, initialWeight, isOpen, onClose, categories = [] }) => {
  const { cart, setItemQuantity, removeFromCart } = useCart();

  const hasVariants = Boolean(item && Array.isArray(item.variants) && item.variants.length > 0);

  const [weight, setWeight] = useState(initialWeight);
  const custom = item?.customWeights || [];
  const customIndex = custom.findIndex(v => v.weight === weight);
  const currentVariant = hasVariants
    ? custom[customIndex] || item.variants.find(v => v.weight === weight) || item.variants[0]
    : null;
  const [quantity, setQuantity] = useState(() => {
    if (!item) return 1;
    const initialCartId = currentVariant ? `${item.id}_${currentVariant.weight}` : item.id;
    const existing = cart.find((c) => c.id === initialCartId);
    return existing ? existing.quantity : 1;
  });
  const [addedAnimation, setAddedAnimation] = useState(false);

  const currentPrice = currentVariant
    ? (currentVariant.offerPrice || currentVariant.price)
    : item ? item.price : 0;

  const cartItemId = item
    ? currentVariant
      ? `${item.id}_${currentVariant.weight}`
      : item.id
    : "";

  const existingInCart = cart.find((c) => c.id === cartItemId);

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
  const categoryName = categoryObj ? categoryObj.name : "Cake special";

  const handleSelectVariant = (nextVariant) => {
    setWeight(nextVariant.weight);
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
    }, 380);
  };

  const totalPrice = currentPrice * quantity;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-foreground/55 backdrop-blur-xs transition-opacity animate-in fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="item-detail-title"
    >
      <div
        className="relative bg-white w-full max-w-lg rounded-t-3xl sm:rounded-3xl border border-divider shadow-[0_20px_48px_rgba(23,11,40,0.24)] overflow-hidden flex flex-col max-h-[92vh] sm:max-h-[90vh] animate-in slide-in-from-bottom-6 sm:zoom-in-95"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close cake details"
          className="absolute top-3.5 right-3.5 z-20 w-9 h-9 rounded-full bg-white/90 hover:bg-white text-foreground border border-divider/60 flex items-center justify-center transition-colors shadow-sm cursor-pointer"
        >
          <X className="w-4.5 h-4.5" />
        </button>

        {/* Scrollable body */}
        <div className="overflow-y-auto flex-1 overscroll-contain">
          {/* Cake photo */}
          <div className="relative w-full min-h-[200px] bg-surface-alt flex items-center justify-center overflow-hidden">
            {item.image ? (
              <CakePreview item={item} detail />
            ) : (
              <div className="text-center p-10 flex flex-col items-center">
                <div className="w-16 h-16 rounded-2xl bg-white border border-divider flex items-center justify-center mb-2.5">
                  <CakeSlice className="w-8 h-8 text-primary" />
                </div>
                <span className="text-xs text-secondary font-medium">{item.name}</span>
              </div>
            )}

            <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between gap-2 pointer-events-none">
              <span className="bg-white/95 text-foreground text-xs font-semibold px-3 py-1 rounded-full shadow-sm border border-divider/60">
                {categoryName}
              </span>
              {item.originalPrice && !currentVariant && (
                <span className="bg-gold text-white text-xs font-semibold px-3 py-1 rounded-full shadow-sm">
                  Special price
                </span>
              )}
            </div>
          </div>

          {/* Content */}
          <div className="p-5 sm:p-6 space-y-5">
            <div>
              <div className="flex items-start justify-between gap-3">
                <h2
                  id="item-detail-title"
                  className="font-display text-2xl font-semibold text-foreground leading-snug"
                >
                  {item.name}
                </h2>
                {existingInCart && (
                  <span className="shrink-0 text-xs font-semibold text-success bg-success-light px-2.5 py-1 rounded-full">
                    {existingInCart.quantity} in box
                  </span>
                )}
              </div>

              <div className="flex items-baseline gap-2.5 mt-2 tabular-nums">
                <span className="text-2xl font-bold text-primary-dark">₹{currentPrice}</span>
                {item.originalPrice && !currentVariant && (
                  <span className="text-sm text-muted line-through">
                    ₹{item.originalPrice}
                  </span>
                )}
              </div>
            </div>

            <PickupStatus stock={(currentVariant || item).stock} />
            {item.description ? (
              <p className="text-sm text-secondary leading-relaxed max-w-[65ch]">
                {item.description}
              </p>
            ) : null}

            {hasVariants && (
              <div className="space-y-2.5 pt-2 border-t border-divider-light">
                <p className="text-xs font-semibold text-secondary">
                  Choose cake weight
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {item.variants.map((v, idx) => {
                    const isSelected = currentVariant?.weight === v.weight;
                    const vPrice = v.offerPrice || v.price;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleSelectVariant(v)}
                        className={`px-3 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          isSelected
                            ? "bg-primary text-white border-primary shadow-xs"
                            : "bg-surface-alt/60 hover:bg-primary-soft text-foreground border-divider"
                        }`}
                      >
                        <p className={`text-xs font-medium ${isSelected ? "text-primary-border" : "text-secondary"}`}>
                          {v.weight}
                        </p>
                        <p className={`text-sm font-bold tabular-nums mt-0.5 ${isSelected ? "text-white" : "text-foreground"}`}>
                          ₹{vPrice}
                        </p>
                      </button>
                    );
                  })}
                  {custom.length > 0 && (
                    <button type="button" aria-pressed={customIndex >= 0}
                      onClick={() => handleSelectVariant(custom[customIndex] || custom[0])}
                      className="rounded-xl border border-divider text-xs font-semibold text-primary cursor-pointer aria-pressed:bg-primary aria-pressed:text-white">
                      Custom weight
                    </button>
                  )}
                </div>
                {customIndex >= 0 && (
                  <div className="flex items-center justify-between rounded-xl bg-surface-alt px-3 py-2">
                    <span className="text-xs text-secondary">1.5–5 kg</span>
                    <div className="flex items-center gap-2">
                      {[-1, 1].map(step => (
                        <React.Fragment key={step}>
                          {step === 1 && <strong className="w-16 text-center tabular-nums">{weight}</strong>}
                          <button type="button" aria-label={step < 0 ? "Decrease weight" : "Increase weight"}
                            disabled={!custom[customIndex + step]}
                            className="grid size-11 place-items-center rounded-full bg-primary text-white disabled:opacity-30 cursor-pointer"
                            onClick={() => handleSelectVariant(custom[customIndex + step])}>
                            {step < 0 ? <Minus size={18} /> : <Plus size={18} />}
                          </button>
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Quantity selector */}
            <div className="flex items-center justify-between pt-4 border-t border-divider-light">
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Quantity
                </p>
                <p className="text-xs text-secondary mt-0.5 tabular-nums">
                  {quantity === 0
                    ? "Removed from box"
                    : quantity === 5
                    ? `₹${totalPrice} (maximum 5 per order)`
                    : `Subtotal ₹${totalPrice}`}
                </p>
              </div>

              <div className="flex items-center bg-surface-alt rounded-full p-1 border border-divider">
                <button
                  type="button"
                  onClick={handleDecrease}
                  disabled={quantity === 0}
                  aria-label="Decrease quantity"
                  className={`w-9 h-9 rounded-full flex items-center justify-center transition-all ${
                    quantity === 0
                      ? "text-disabled cursor-not-allowed"
                      : "bg-white text-foreground hover:bg-primary-light active:scale-95 shadow-xs cursor-pointer"
                  }`}
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className={`w-10 text-center font-bold text-sm tabular-nums ${quantity === 0 ? "text-danger" : "text-foreground"}`}>
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={handleIncrease}
                  disabled={quantity >= 5}
                  aria-label="Increase quantity"
                  className={`w-9 h-9 rounded-full flex items-center justify-center transition-all ${
                    quantity >= 5
                      ? "text-disabled cursor-not-allowed"
                      : "bg-white text-foreground hover:bg-primary-light active:scale-95 shadow-xs cursor-pointer"
                  }`}
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Footer action */}
        <div className="p-4 sm:p-5 bg-white border-t border-divider shrink-0">
          {quantity === 0 ? (
            <button
              type="button"
              disabled
              className="w-full py-3.5 px-6 rounded-full font-semibold text-sm bg-surface-alt text-muted border border-divider cursor-not-allowed"
            >
              Select at least 1 cake to add
            </button>
          ) : (
            <button
              type="button"
              onClick={handleAddToCart}
              className={`w-full py-3.5 px-6 rounded-full font-semibold text-sm flex items-center justify-between transition-all active:scale-[0.99] cursor-pointer ${
                addedAnimation
                  ? "bg-success text-white"
                  : "bg-primary hover:bg-primary-hover text-white shadow-[0_6px_18px_rgba(54,13,122,0.24)]"
              }`}
            >
              <span className="flex items-center gap-2">
                {addedAnimation ? (
                  <Check className="w-4.5 h-4.5" />
                ) : (
                  <ShoppingBag className="w-4.5 h-4.5" />
                )}
                <span>
                  {addedAnimation
                    ? "Added to cart"
                    : existingInCart
                    ? `Update cart (${quantity})`
                    : `Add to cart (${quantity})`}
                </span>
              </span>
              <span className="font-bold tabular-nums">₹{totalPrice}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
