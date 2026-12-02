// webMenu/src/pages/CartPage.jsx
import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { Plus, Minus, Trash2, ShoppingBag, ChevronRight, Gift } from "lucide-react";
import { useCart } from "../context/CartContext";
import { AppHeader } from "../components/AppHeader";

export const CartPage = () => {
  const { cart, updateQuantity, removeFromCart, cartTotal, cartCount, clearCart } = useCart();
  const navigate = useNavigate();

  return (
    <div
      className={`min-h-screen bg-canvas text-foreground transition-all ${
        cart.length > 0 ? "pb-32" : "pb-16"
      }`}
    >
      {/* Top Header */}
      <AppHeader
        title="Your Cake Cart"
        subtitle="Lavino Cake Studio • Cherupuzha"
        backTo="/"
        backLabel="Return to Menu"
        maxWidthClass="max-w-2xl"
        rightSlot={
          cartCount > 0 ? (
            <button
              type="button"
              onClick={clearCart}
              className="text-xs font-bold text-danger hover:bg-danger-light px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
            >
              Clear Cart
            </button>
          ) : null
        }
      />

      {/* Main Content */}
      <main className="max-w-2xl mx-auto px-4 pt-4">
        {cart.length === 0 ? (
          <div className="bg-white rounded-3xl p-12 text-center border border-divider-light shadow-[0_1px_3px_rgba(26,16,43,0.05)] my-6">
            <div className="w-20 h-20 rounded-2xl bg-primary-light text-primary flex items-center justify-center mx-auto mb-4">
              <ShoppingBag className="w-9 h-9" />
            </div>
            <h2 className="font-extrabold text-xl text-foreground">Your Cart is Empty</h2>
            <p className="text-xs text-muted mt-1 max-w-sm mx-auto">
              You haven&apos;t selected any cakes yet. Browse our freshly baked collection and treat yourself!
            </p>
            <Link
              to="/"
              className="inline-flex items-center gap-2 mt-6 px-6 py-3 bg-primary hover:bg-primary-hover text-white font-extrabold text-sm rounded-xl shadow-[0_3px_10px_rgba(62,15,141,0.22)] transition-all active:scale-95"
            >
              <span>Explore Cake Menu</span>
              <ChevronRight className="w-4 h-4" />
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Selected Items Card */}
            <div className="bg-white rounded-2xl p-4 border border-divider-light shadow-[0_1px_3px_rgba(26,16,43,0.05)] space-y-3">
              <div className="flex items-center justify-between border-b border-divider-light pb-2.5">
                <h2 className="text-xs font-extrabold text-secondary uppercase tracking-wider">
                  Selected Cakes ({cartCount})
                </h2>
                <span className="text-[11px] font-bold text-primary-dark bg-primary-soft border border-primary-border px-2.5 py-0.5 rounded-full">
                  Cake Studio &amp; Kitchen
                </span>
              </div>

              <div className="divide-y divide-divider-light">
                {cart.map((item) => (
                  <div key={item.id} className="py-3 flex items-center justify-between gap-3">
                    {/* Item Thumbnail */}
                    <div className="w-14 h-14 rounded-xl overflow-hidden bg-surface-alt shrink-0 border border-divider-light flex items-center justify-center">
                      {item.image ? (
                        <img
                          src={item.image}
                          alt={item.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full bg-primary-light flex items-center justify-center">
                          <Gift className="w-6 h-6 text-primary" />
                        </div>
                      )}
                    </div>

                    {/* Item Info */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="font-bold text-sm text-foreground truncate">{item.name}</p>
                        {item.variant && (
                          <span className="bg-primary-light text-primary-dark text-[10px] font-extrabold px-1.5 py-0.5 rounded-md border border-primary-border">
                            {item.variant}
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-semibold text-primary-dark mt-0.5">
                        ₹{item.price} each • Subtotal: ₹{item.price * item.quantity}
                      </p>
                    </div>

                    {/* Quantity Controls */}
                    <div className="flex items-center bg-primary-soft rounded-lg border border-primary-border">
                      <button
                        type="button"
                        onClick={() => updateQuantity(item.id, -1)}
                        className="w-7 h-7 flex items-center justify-center text-primary-dark hover:bg-primary-light rounded-l active:scale-95 cursor-pointer"
                        title={item.quantity === 1 ? "Deselect / Remove" : "Decrease"}
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-7 text-center font-extrabold text-xs text-primary-dark">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => item.quantity < 5 && updateQuantity(item.id, 1)}
                        disabled={item.quantity >= 5}
                        className={`w-7 h-7 flex items-center justify-center rounded-r transition-colors ${
                          item.quantity >= 5
                            ? "text-disabled cursor-not-allowed bg-primary-soft/50"
                            : "text-primary-dark hover:bg-primary-light active:scale-95 cursor-pointer"
                        }`}
                        title={item.quantity >= 5 ? "Max 5 reached" : "Increase"}
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Delete Item */}
                    <button
                      type="button"
                      onClick={() => removeFromCart(item.id)}
                      className="p-1.5 text-muted hover:text-danger hover:bg-danger-light/60 rounded-lg transition-colors cursor-pointer"
                      title="Remove item"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Bill Summary */}
            <div className="bg-white rounded-2xl p-4 border border-divider-light shadow-[0_1px_3px_rgba(26,16,43,0.05)] space-y-2.5">
              <h2 className="text-xs font-extrabold text-secondary uppercase tracking-wider">
                Bill Details
              </h2>
              <div className="flex justify-between text-xs text-secondary">
                <span>Item Total ({cartCount} {cartCount === 1 ? "item" : "items"})</span>
                <span className="font-semibold text-foreground">₹{cartTotal}</span>
              </div>
              <div className="flex justify-between text-xs text-secondary">
                <span>Bakery Packaging</span>
                <span className="font-bold text-[#047857]">FREE</span>
              </div>
              <div className="border-t border-dashed border-divider pt-2.5 flex justify-between items-center text-base font-black text-foreground">
                <span>Total Amount to Pay</span>
                <span className="text-primary-dark text-lg">₹{cartTotal}</span>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Fixed Sticky Bottom Continue Bar */}
      {cart.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-divider-light shadow-[0_-6px_24px_rgba(26,16,43,0.1)] p-3 sm:p-4">
          <div className="max-w-2xl mx-auto">
            <button
              type="button"
              onClick={() => navigate("/checkout")}
              className="w-full py-3.5 sm:py-4 px-5 sm:px-6 bg-gradient-to-r from-primary via-primary-hover to-primary-dark hover:from-primary-hover hover:to-primary-deep text-white font-extrabold rounded-2xl text-base shadow-[0_6px_20px_rgba(26,16,43,0.22)] transition-all active:scale-[0.98] flex items-center justify-between border border-primary-border-strong/40 cursor-pointer"
            >
              <div className="text-left">
                <p className="text-[11px] uppercase tracking-wider text-primary-border font-bold">
                  Next: Enter Customer Details
                </p>
                <p className="text-base font-black">
                  Place Order • ₹{cartTotal}{" "}
                  <span className="text-xs font-normal text-primary-border/90 ml-1">
                    ({cartCount} {cartCount === 1 ? "cake" : "cakes"})
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-1.5 bg-white text-primary-dark px-4 py-2.5 rounded-xl font-extrabold text-xs sm:text-sm shadow-xs hover:bg-primary-soft shrink-0">
                <span>Continue</span>
                <ChevronRight className="w-4 h-4 text-primary" />
              </div>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
