// webMenu/src/pages/MenuPage.jsx
import React, { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Search, ShoppingBag, Plus, Minus, ChevronRight, WifiOff, RefreshCw, Gift, X, ScanLine } from "lucide-react";
import { useCart } from "../context/CartContext";
import { useServerStatus } from "../context/ServerStatusContext";
import { AppHeader } from "../components/AppHeader";
import { ItemDetailModal } from "../components/ItemDetailModal";
import { CakeSearchModal } from "../components/CakeSearchModal";

const MenuItemCard = ({ item, categoryName, onAdd, cart, updateQuantity, onOpenDetail }) => {
  const hasVariants = Array.isArray(item.variants) && item.variants.length > 0;
  const [selectedVariantIndex, setSelectedVariantIndex] = useState(0);

  const currentVariant = hasVariants ? item.variants[selectedVariantIndex] : null;
  const cartItemId = currentVariant ? `${item.id}_${currentVariant.weight}` : item.id;
  const cartItem = cart.find((c) => c.id === cartItemId);

  const displayPrice = currentVariant
    ? (currentVariant.offerPrice || currentVariant.price)
    : item.price;

  const isSoldOut = item.available === false;

  return (
    <div
      onClick={() => onOpenDetail && onOpenDetail(item)}
      className={`rounded-2xl p-3.5 sm:p-4 border transition-all cursor-pointer flex gap-3.5 group ${
        isSoldOut
          ? "bg-surface-alt border-divider-light opacity-75"
          : "bg-white border-divider-light shadow-[0_1px_3px_rgba(26,16,43,0.05)] hover:shadow-[0_3px_8px_rgba(26,16,43,0.08)] hover:border-primary-border-strong"
      }`}
    >
      {/* Thumbnail */}
      <div className="w-24 h-24 rounded-xl overflow-hidden bg-surface-alt border border-divider-light shrink-0 relative flex items-center justify-center">
        {item.image ? (
          <img
            src={item.image}
            alt={item.name}
            className={`w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 ${
              isSoldOut ? "grayscale opacity-60" : ""
            }`}
          />
        ) : (
          <div className="w-full h-full bg-primary-light flex items-center justify-center">
            <Gift className="w-8 h-8 text-primary" />
          </div>
        )}
        {isSoldOut && (
          <span className="absolute inset-0 bg-foreground/55 backdrop-blur-[1px] flex items-center justify-center text-white text-[10px] font-extrabold tracking-wider uppercase">
            Sold Out
          </span>
        )}
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-1.5 mb-0.5 flex-wrap">
            {categoryName && (
              <span className="text-[10px] font-bold uppercase tracking-wider text-secondary">
                {categoryName}
              </span>
            )}
            {!isSoldOut && item.originalPrice && !hasVariants && (
              <span className="bg-danger text-white text-[9px] font-extrabold px-1.5 py-0.5 rounded tracking-wide">
                OFFER
              </span>
            )}
          </div>

          <h3 className="font-bold text-foreground text-sm leading-snug group-hover:text-primary transition-colors">
            {item.name}
          </h3>

          {item.description && (
            <p className="text-secondary text-xs mt-1 line-clamp-2 leading-relaxed">
              {item.description}
            </p>
          )}

          {/* Weight Variant Selector Chips */}
          {hasVariants && (
            <div
              className="mt-2 flex flex-wrap gap-1.5 items-center"
              onClick={(e) => e.stopPropagation()}
            >
              <span className="text-[10px] font-bold text-muted uppercase tracking-wider mr-0.5">
                Size:
              </span>
              {item.variants.map((v, idx) => {
                const isSelected = selectedVariantIndex === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedVariantIndex(idx);
                    }}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-bold transition-all border cursor-pointer ${
                      isSelected
                        ? "bg-primary text-white border-primary shadow-xs"
                        : "bg-primary-soft text-primary-dark border-primary-border hover:bg-primary-light"
                    }`}
                  >
                    {v.weight}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-divider-light">
          <div className="flex items-baseline gap-2">
            <span className="font-extrabold text-base text-primary-dark">₹{displayPrice}</span>
            {item.originalPrice && !currentVariant && (
              <span className="text-xs text-muted line-through">₹{item.originalPrice}</span>
            )}
          </div>

          {/* Add / Qty Controls */}
          {isSoldOut ? (
            <span className="bg-surface-alt text-muted px-2.5 py-1.5 rounded-lg text-xs font-bold border border-divider cursor-not-allowed">
              Sold Out
            </span>
          ) : cartItem ? (
            <div
              className="flex items-center bg-primary-soft rounded-lg border border-primary-border"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  updateQuantity(cartItemId, -1);
                }}
                className="w-7 h-7 flex items-center justify-center text-primary-dark hover:bg-primary-light rounded-l active:scale-95 cursor-pointer"
                title={cartItem.quantity === 1 ? "Remove from cart" : "Decrease"}
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="w-7 text-center font-extrabold text-xs text-primary-dark">
                {cartItem.quantity}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (cartItem.quantity < 5) {
                    updateQuantity(cartItemId, 1);
                  }
                }}
                disabled={cartItem.quantity >= 5}
                className={`w-7 h-7 flex items-center justify-center rounded-r transition-colors ${
                  cartItem.quantity >= 5
                    ? "text-disabled cursor-not-allowed bg-primary-soft/50"
                    : "text-primary-dark hover:bg-primary-light active:scale-95 cursor-pointer"
                }`}
                title={cartItem.quantity >= 5 ? "Max 5 reached" : "Increase"}
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onAdd(item, currentVariant);
              }}
              className="bg-primary hover:bg-primary-hover active:scale-95 text-white px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1 shadow-[0_1px_3px_rgba(26,16,43,0.12)] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>ADD</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export const MenuPage = () => {
  const { categories, menuItems, loading, cart, addToCart, updateQuantity, cartTotal, cartCount, refreshMenu } =
    useCart();
  const { isConnected, isChecking, retryConnection } = useServerStatus();
  const [selectedCat, setSelectedCat] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedDetailItem, setSelectedDetailItem] = useState(null);
  const [isCakeSearchOpen, setIsCakeSearchOpen] = useState(false);
  const navigate = useNavigate();

  // Group items section-wise by category in sequential order
  const categorySections = useMemo(() => {
    const activeCats =
      selectedCat === "all"
        ? categories
        : categories.filter((c) => c.id === selectedCat);

    return activeCats
      .map((cat, idx) => {
        const catItems = menuItems.filter((item) => {
          if (item.categoryId !== cat.id) return false;
          if (searchTerm.trim()) {
            const q = searchTerm.toLowerCase();
            return (
              item.name.toLowerCase().includes(q) ||
              (item.description && item.description.toLowerCase().includes(q))
            );
          }
          return true;
        });

        return {
          category: cat,
          categoryIndex: idx,
          items: catItems,
        };
      })
      .filter((sec) => sec.items.length > 0);
  }, [categories, menuItems, selectedCat, searchTerm]);

  return (
    <div
      className={`min-h-screen bg-canvas text-foreground transition-all ${
        cartCount > 0 ? "pb-32" : "pb-24"
      }`}
    >
      {/* Top Brand Header matching menuApp */}
      <AppHeader
        title="Lavino Cake Studio"
        subtitle="Cherupuzha • Cake Studio & Kitchen"
        maxWidthClass="max-w-4xl"
        rightSlot={
          <button
            type="button"
            onClick={() => setIsCakeSearchOpen(true)}
            aria-label="Find a cake by photo"
            title="Find a cake by photo"
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-primary-light hover:bg-primary-border/60 text-primary border border-primary-border transition-colors flex items-center justify-center cursor-pointer"
          >
            <ScanLine className="w-5 h-5" />
          </button>
        }
      />

      {/* Main Container */}
      <main className="max-w-4xl mx-auto px-4 pt-4">
        {/* Search Bar */}
        <div className="relative mb-3.5">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted pointer-events-none" />
          <input
            type="text"
            placeholder="Search cakes, pastries, desserts..."
            className="w-full bg-white border border-divider rounded-xl pl-10 pr-9 py-2.5 text-sm text-foreground placeholder:text-muted shadow-[0_1px_3px_rgba(26,16,43,0.05)] focus:outline-none focus:ring-2 focus:ring-accent focus:border-accent transition-all"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          {searchTerm.length > 0 && (
            <button
              type="button"
              onClick={() => setSearchTerm("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-secondary rounded-full cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Category Horizontal Filter Pills */}
        <div className="flex gap-2 overflow-x-auto pb-3 mb-5 border-b border-divider-light scrollbar-hide">
          <button
            type="button"
            onClick={() => setSelectedCat("all")}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold shrink-0 border transition-all cursor-pointer ${
              selectedCat === "all"
                ? "bg-primary text-white border-primary shadow-xs"
                : "bg-white text-secondary border-divider hover:bg-primary-soft hover:border-primary-border"
            }`}
          >
            All ({menuItems.length})
          </button>
          {categories.map((cat, idx) => {
            const count = menuItems.filter((i) => i.categoryId === cat.id).length;
            const isSelected = selectedCat === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCat(cat.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold shrink-0 border transition-all cursor-pointer ${
                  isSelected
                    ? "bg-primary text-white border-primary shadow-xs"
                    : "bg-white text-secondary border-divider hover:bg-primary-soft hover:border-primary-border"
                }`}
              >
                #{idx + 1} {cat.name} ({count})
              </button>
            );
          })}
        </div>

        {/* Section-Wise Menu Items by Category */}
        {loading && menuItems.length === 0 ? (
          <div className="bg-white rounded-3xl p-12 text-center border border-divider-light shadow-[0_1px_3px_rgba(26,16,43,0.05)] my-6">
            <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <h3 className="font-extrabold text-base text-foreground">Loading Cake Menu...</h3>
            <p className="text-xs text-muted mt-1">Fetching freshly baked items from kitchen</p>
          </div>
        ) : !loading && isConnected === false && menuItems.length === 0 ? (
          <div className="bg-white rounded-3xl p-10 text-center border border-danger-light shadow-[0_1px_3px_rgba(26,16,43,0.05)] my-6">
            <div className="w-14 h-14 rounded-2xl bg-danger-light text-danger flex items-center justify-center mx-auto mb-3">
              <WifiOff className="w-7 h-7" />
            </div>
            <h3 className="font-extrabold text-base text-foreground">Server is Not Connected</h3>
            <p className="text-xs text-secondary max-w-sm mx-auto mt-1 mb-5">
              Unable to reach the cake studio backend server. Please verify the server is running and try again.
            </p>
            <button
              onClick={async () => {
                const ok = await retryConnection();
                if (ok && refreshMenu) refreshMenu();
              }}
              disabled={isChecking}
              type="button"
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-danger hover:opacity-90 active:scale-95 text-white rounded-xl text-xs font-bold transition-all shadow-md cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? "animate-spin" : ""}`} />
              <span>{isChecking ? "Connecting..." : "Retry Connection"}</span>
            </button>
          </div>
        ) : categorySections.length === 0 ? (
          <div className="bg-white rounded-3xl p-12 text-center border border-divider-light shadow-[0_1px_3px_rgba(26,16,43,0.05)] my-6">
            <div className="w-16 h-16 rounded-2xl bg-primary-light text-primary flex items-center justify-center mx-auto mb-3">
              <Gift className="w-8 h-8" />
            </div>
            <h3 className="font-extrabold text-base text-foreground">No Bakes Found</h3>
            <p className="text-xs text-muted mt-1">
              {searchTerm
                ? `No items matched "${searchTerm}". Try another search keyword.`
                : "No items available in this category."}
            </p>
          </div>
        ) : (
          <div className="space-y-7">
            {categorySections.map((sec) => (
              <section key={sec.category.id} className="space-y-3.5">
                {/* Category Section Header Card matching menuApp */}
                <div className="flex items-center justify-between bg-primary-soft border border-primary-border rounded-xl px-3.5 py-2.5 shadow-[0_1px_3px_rgba(26,16,43,0.05)]">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="bg-primary-light border border-primary-border text-primary-dark font-extrabold text-[11px] px-2 py-0.5 rounded-md shrink-0">
                      #{sec.categoryIndex + 1}
                    </span>
                    <h2 className="font-extrabold text-sm sm:text-base text-foreground tracking-tight truncate">
                      {sec.category.name}
                    </h2>
                  </div>
                  <span className="bg-white border border-divider-light text-secondary text-[11px] font-bold px-2.5 py-0.5 rounded-full shrink-0">
                    {sec.items.length} {sec.items.length === 1 ? "cake" : "cakes"}
                  </span>
                </div>

                {/* Section Items Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {sec.items.map((item) => (
                    <MenuItemCard
                      key={item.id}
                      item={item}
                      categoryName={sec.category.name}
                      onAdd={addToCart}
                      cart={cart}
                      updateQuantity={updateQuantity}
                      onOpenDetail={setSelectedDetailItem}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </main>

      {/* Item Details Modal Overlay */}
      <ItemDetailModal
        key={selectedDetailItem?.id || "closed"}
        item={selectedDetailItem}
        isOpen={Boolean(selectedDetailItem)}
        onClose={() => setSelectedDetailItem(null)}
        categories={categories}
      />

      {isCakeSearchOpen && <CakeSearchModal onClose={() => setIsCakeSearchOpen(false)} />}

      {/* Floating Bottom View Cart Bar */}
      {cartCount > 0 && (
        <div className="fixed bottom-4 left-4 right-4 max-w-lg mx-auto z-40 animate-in slide-in-from-bottom-4">
          <button
            type="button"
            onClick={() => navigate("/cart")}
            className="w-full bg-gradient-to-r from-primary via-primary-hover to-primary-dark hover:from-primary-hover hover:to-primary-deep text-white rounded-2xl p-3.5 shadow-[0_8px_24px_rgba(26,16,43,0.28)] flex items-center justify-between transition-all active:scale-[0.98] border border-primary-border-strong/40 cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white/15 backdrop-blur-md flex items-center justify-center shrink-0">
                <ShoppingBag className="w-5 h-5 text-white" />
              </div>
              <div className="text-left min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-primary-border">
                    {cartCount} {cartCount === 1 ? "item" : "items"}
                  </span>
                  <span className="text-primary-border-strong">•</span>
                  <span className="text-base font-black">₹{cartTotal}</span>
                </div>
                <p className="text-[11px] text-primary-light/90 line-clamp-1 max-w-[200px] sm:max-w-[260px]">
                  {cart.map((c) => `${c.quantity}x ${c.name}${c.variant ? ` (${c.variant})` : ""}`).join(", ")}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 bg-white text-primary-dark font-extrabold text-xs px-4 py-2.5 rounded-xl shadow-xs hover:bg-primary-soft shrink-0">
              <span>View Cart</span>
              <ChevronRight className="w-4 h-4 text-primary" />
            </div>
          </button>
        </div>
      )}
    </div>
  );
};
