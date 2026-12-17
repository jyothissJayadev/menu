// webMenu/src/pages/CartPage.jsx
import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { Plus, Minus, Trash2, ShoppingBag, ChevronRight, CakeSlice } from "lucide-react";
import { useCart } from "../context/useCart";
import { AppHeader } from "../components/AppHeader";

export const CartPage = () => {
  const { cart, updateQuantity, removeFromCart, cartTotal, cartCount, clearCart } = useCart();
  const navigate = useNavigate();

  return (
    <div
      className={`min-h-screen bg-canvas text-foreground ${
        cart.length > 0 ? "pb-32 md:pb-16" : "pb-16"
      }`}
    >
      <AppHeader
        title="Your cake box"
        subtitle="Lavino Cake Studio, Cherupuzha"
        backTo="/"
        backLabel="Back to menu"
        maxWidthClass="max-w-4xl"
        rightSlot={
          cartCount > 0 ? (
            <button
              type="button"
              onClick={clearCart}
              className="text-xs font-semibold text-danger hover:bg-danger-light px-3 py-1.5 rounded-full transition-colors cursor-pointer"
            >
              Clear box
            </button>
          ) : null
        }
      />

      <main className="max-w-4xl mx-auto px-4 sm:px-6 pt-6">
        {cart.length === 0 ? (
          <div className="bg-white rounded-3xl p-12 text-center border border-divider my-6 max-w-lg mx-auto">
            <div className="w-16 h-16 rounded-2xl bg-primary-soft text-primary flex items-center justify-center mx-auto mb-4">
              <ShoppingBag className="w-8 h-8" />
            </div>
            <h2 className="font-display font-semibold text-2xl text-foreground">
              Your cake box is empty
            </h2>
            <p className="text-sm text-secondary mt-2 max-w-sm mx-auto leading-relaxed">
              Browse our freshly baked cakes, cheesecakes, and pastries to build a pickup order.
            </p>
            <Link
              to="/"
              className="inline-flex items-center gap-2 mt-6 px-6 py-3 bg-primary hover:bg-primary-hover text-white font-semibold text-sm rounded-full transition-all active:scale-95"
            >
              <span>Browse the menu</span>
              <ChevronRight className="w-4 h-4" />
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-[1fr_320px] gap-6 items-start">
            {/* Selected Cakes List */}
            <section className="bg-white rounded-2xl border border-divider overflow-hidden">
              <div className="px-5 py-4 border-b border-divider-light flex items-center justify-between">
                <h2 className="font-display font-semibold text-lg text-foreground">
                  Selected cakes
                </h2>
                <span className="text-xs font-medium text-secondary tabular-nums">
                  {cartCount} {cartCount === 1 ? "item" : "items"}
                </span>
              </div>

              <div className="divide-y divide-divider-light px-5">
                {cart.map((item) => (
                  <div key={item.id} className="py-4 flex items-center justify-between gap-3.5">
                    <div className="w-16 h-16 rounded-xl overflow-hidden bg-surface-alt shrink-0 border border-divider-light flex items-center justify-center">
                      {item.image ? (
                        <img
                          src={item.image}
                          alt={item.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <CakeSlice className="w-6 h-6 text-primary/60" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-display font-semibold text-base text-foreground truncate">
                          {item.name}
                        </p>
                        {item.variant && (
                          <span className="bg-surface-alt text-primary-dark text-xs font-semibold px-2 py-0.5 rounded-full border border-divider">
                            {item.variant}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-secondary mt-1 tabular-nums">
                        ₹{item.price} each — Subtotal ₹{item.price * item.quantity}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="flex items-center bg-surface-alt rounded-full border border-divider p-0.5">
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.id, -1)}
                          aria-label={item.quantity === 1 ? `Remove ${item.name}` : `Decrease ${item.name} quantity`}
                          className="w-7 h-7 flex items-center justify-center text-primary-dark hover:bg-white rounded-full active:scale-95 transition-colors cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-7 text-center font-bold text-xs text-foreground tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => item.quantity < 5 && updateQuantity(item.id, 1)}
                          disabled={item.quantity >= 5}
                          aria-label={`Increase ${item.name} quantity`}
                          className={`w-7 h-7 flex items-center justify-center rounded-full transition-colors ${
                            item.quantity >= 5
                              ? "text-disabled cursor-not-allowed"
                              : "text-primary-dark hover:bg-white active:scale-95 cursor-pointer"
                          }`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => removeFromCart(item.id)}
                        aria-label={`Remove ${item.name}`}
                        className="p-2 text-muted hover:text-danger hover:bg-danger-light rounded-full transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Bill Summary & Desktop CTA */}
            <aside className="bg-white rounded-2xl p-5 border border-divider space-y-4 md:sticky md:top-24">
              <h2 className="font-display font-semibold text-lg text-foreground border-b border-divider-light pb-3">
                Order summary
              </h2>

              <div className="space-y-2.5 text-sm">
                <div className="flex justify-between text-secondary">
                  <span>
                    Items ({cartCount})
                  </span>
                  <span className="font-semibold text-foreground tabular-nums">₹{cartTotal}</span>
                </div>
                <div className="flex justify-between text-secondary">
                  <span>Studio box &amp; packaging</span>
                  <span className="font-semibold text-success">Free</span>
                </div>
              </div>

              <div className="border-t border-dashed border-divider pt-3 flex justify-between items-baseline">
                <span className="text-sm font-semibold text-foreground">Total to pay</span>
                <span className="font-display text-2xl font-semibold text-primary-dark tabular-nums">
                  ₹{cartTotal}
                </span>
              </div>

              <button
                type="button"
                onClick={() => navigate("/checkout")}
                className="hidden md:flex w-full py-3.5 px-5 bg-primary hover:bg-primary-hover text-white font-semibold rounded-full text-sm shadow-[0_6px_18px_rgba(54,13,122,0.24)] transition-all active:scale-[0.99] items-center justify-center gap-2 cursor-pointer"
              >
                <span>Continue to checkout</span>
                <ChevronRight className="w-4 h-4" />
              </button>

              <Link
                to="/"
                className="block text-center text-xs font-semibold text-secondary hover:text-primary transition-colors pt-1"
              >
                Add more cakes
              </Link>
            </aside>
          </div>
        )}
      </main>

      {/* Mobile Sticky Continue Bar */}
      {cart.length > 0 && (
        <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-divider p-3.5">
          <div className="max-w-xl mx-auto">
            <button
              type="button"
              onClick={() => navigate("/checkout")}
              className="w-full py-3.5 px-5 bg-primary hover:bg-primary-hover text-white font-semibold rounded-full text-sm shadow-[0_8px_22px_rgba(54,13,122,0.28)] transition-all active:scale-[0.99] flex items-center justify-between cursor-pointer"
            >
              <span className="tabular-nums">
                ₹{cartTotal} for {cartCount} {cartCount === 1 ? "cake" : "cakes"}
              </span>
              <span className="flex items-center gap-1 bg-white text-primary-dark px-3.5 py-1.5 rounded-full text-xs font-bold">
                <span>Checkout</span>
                <ChevronRight className="w-3.5 h-3.5 text-primary" />
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
