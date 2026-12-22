import { CakePreview } from "../components/CakePreview";
// webMenu/src/pages/MenuPage.jsx
import React, { useState, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Search,
  ShoppingBag,
  Plus,
  Minus,
  ChevronRight,
  WifiOff,
  RefreshCw,
  CakeSlice,
  X,
  ScanLine,
} from "lucide-react";
import { liveCakes } from "../liveStock";
import { useCart } from "../context/useCart";
import { useServerStatus } from "../context/useServerStatus";
import { AppHeader } from "../components/AppHeader";
import { ItemDetailModal } from "../components/ItemDetailModal";
import { CakeSearchModal } from "../components/CakeSearchModal";
import { LavinoLoadingScreen } from "../components/LavinoLoadingScreen";

const MenuItemCard = ({ item, onAdd, cart, updateQuantity, onOpenDetail }) => {
  const hasVariants = Array.isArray(item.variants) && item.variants.length > 0;
  const [weight, setWeight] = useState(null);
  const currentVariant = hasVariants
    ? item.variants.find(v => v.weight === weight) || item.variants.find(v => v.stock > 0) || item.variants[0]
    : null;
  const cartItemId = currentVariant ? `${item.id}_${currentVariant.weight}` : item.id;
  const cartItem = cart.find((c) => c.id === cartItemId);

  const displayPrice = currentVariant
    ? (currentVariant.offerPrice || currentVariant.price)
    : item.price;
  const isLive = (currentVariant || item).stock > 0;

  return (
    <article
      onClick={() => onOpenDetail({ id: item.id, weight: currentVariant?.weight })}
      className="group rounded-2xl bg-white border border-divider hover:border-primary-border-strong transition-colors cursor-pointer flex flex-col overflow-hidden"
    >
      {/* Photo Frame */}
      <div className="relative w-full aspect-[4/3] sm:aspect-[16/10] bg-surface-alt overflow-hidden flex items-center justify-center">
        {item.image ? (
          <CakePreview item={item} />
        ) : (
          <div className="w-full h-full bg-primary-soft flex items-center justify-center">
            <CakeSlice className="w-8 h-8 sm:w-9 sm:h-9 text-primary/60" />
          </div>
        )}

        {item.originalPrice && !hasVariants && (
          <span className="absolute top-2 left-2 sm:top-3 sm:left-3 bg-gold text-white text-[10px] sm:text-xs font-semibold px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full shadow-xs">
            Special price
          </span>
        )}

        {isLive && (
          <span className="absolute top-2 right-2 sm:top-3 sm:right-3 inline-flex items-center gap-1 rounded-full bg-emerald-100/95 border border-emerald-200/80 text-emerald-800 text-[10px] sm:text-xs font-semibold px-2 py-0.5 sm:px-2.5 sm:py-1 shadow-xs">
            <span className="size-1.5 rounded-full bg-emerald-600" />
            Live
          </span>
        )}
      </div>

      {/* Details */}
      <div className="p-2.5 sm:p-3.5 flex-1 flex flex-col justify-between gap-2 sm:gap-2.5">
        <div>
          <h3 className="font-display font-semibold text-sm sm:text-base text-foreground leading-tight line-clamp-2 group-hover:text-primary transition-colors">
            {item.name}
          </h3>

          {item.description && (
            <p className="text-secondary text-[11px] sm:text-xs mt-0.5 sm:mt-1 line-clamp-1 leading-snug max-w-[60ch]">
              {item.description}
            </p>
          )}

          {hasVariants && (
            <div
              className="mt-1.5 sm:mt-2 flex flex-wrap gap-1 sm:gap-1.5 items-center"
              onClick={(e) => e.stopPropagation()}
            >
              {item.variants.map((v, idx) => {
                const isSelected = currentVariant.weight === v.weight;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setWeight(v.weight);
                    }}
                    className={`px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-semibold transition-colors border cursor-pointer ${
                      isSelected
                        ? "bg-primary text-white border-primary"
                        : "bg-surface-alt text-secondary border-divider hover:border-primary-border-strong hover:text-foreground"
                    }`}
                  >
                    {v.weight}
                  </button>
                );
              })}
              {item.customWeights?.length > 0 && (
                <button type="button" className="px-2 py-0.5 rounded-full text-[11px] font-semibold border border-primary text-primary cursor-pointer"
                  onClick={() => onOpenDetail({ id: item.id, weight: item.customWeights[0].weight })}>
                  Custom weight
                </button>
              )}
            </div>
          )}
        </div>

        {/* Price & Action */}
        <div className="flex items-center justify-between gap-1.5 pt-2 sm:pt-2.5 border-t border-divider-light">
          <div className="flex items-baseline gap-1 sm:gap-2 tabular-nums min-w-0">
            <span className="font-bold text-sm sm:text-lg text-foreground">₹{displayPrice}</span>
            {item.originalPrice && !currentVariant && (
              <span className="text-[10px] sm:text-xs text-muted line-through">₹{item.originalPrice}</span>
            )}
          </div>

          {cartItem ? (
            <div
              className="flex items-center bg-primary-soft rounded-full border border-primary-border p-0.5 shrink-0"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  updateQuantity(cartItemId, -1);
                }}
                aria-label={cartItem.quantity === 1 ? `Remove ${item.name} from cart` : `Decrease ${item.name} quantity`}
                className="w-6 h-6 sm:w-7 sm:h-7 flex items-center justify-center text-primary-dark hover:bg-white rounded-full active:scale-95 transition-colors cursor-pointer"
              >
                <Minus className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              </button>
              <span className="w-5 sm:w-7 text-center font-bold text-[11px] sm:text-xs text-primary-dark tabular-nums">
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
                aria-label={`Increase ${item.name} quantity`}
                className={`w-6 h-6 sm:w-7 sm:h-7 flex items-center justify-center rounded-full transition-colors ${
                  cartItem.quantity >= 5
                    ? "text-disabled cursor-not-allowed"
                    : "text-primary-dark hover:bg-white active:scale-95 cursor-pointer"
                }`}
              >
                <Plus className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onAdd(item, currentVariant);
              }}
              className="bg-primary hover:bg-primary-hover active:scale-95 text-white px-2.5 py-1 sm:px-4 sm:py-1.5 rounded-full text-[11px] sm:text-xs font-semibold transition-all flex items-center gap-1 sm:gap-1.5 cursor-pointer shrink-0"
            >
              <Plus className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              <span>Add</span>
            </button>
          )}
        </div>
      </div>
    </article>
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

  const liveItems = useMemo(() => liveCakes(menuItems), [menuItems]);
  const liveOnly = selectedCat === "live";
  const visibleItems = liveOnly ? liveItems : menuItems;
  const detail = visibleItems.find(item => item.id === selectedDetailItem?.id);

  const categorySections = useMemo(() => {
    const activeCats =
      selectedCat === "all" || liveOnly
        ? categories
        : categories.filter((c) => String(c.id) === String(selectedCat));

    return activeCats
      .map((cat) => {
        const catItems = visibleItems.filter((item) => {
          if (String(item.categoryId) !== String(cat.id)) return false;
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
          items: catItems,
        };
      })
      .filter((sec) => sec.items.length > 0);
  }, [categories, visibleItems, selectedCat, searchTerm, liveOnly]);

  if (loading && menuItems.length === 0) {
    return <LavinoLoadingScreen subtitle="Preparing the cake showcase" />;
  }

  return (
    <div
      className={`min-h-screen bg-canvas text-foreground ${
        cartCount > 0 ? "pb-32" : "pb-20"
      }`}
    >
      <AppHeader
        title="Lavino Cake Studio"
        subtitle="Cherupuzha"
        maxWidthClass="max-w-5xl"
        rightSlot={
          <>
            <button
              type="button"
              onClick={() => setIsCakeSearchOpen(true)}
              aria-label="Identify a cake with camera"
              title="Identify a cake with camera"
              className="h-9 px-3 sm:px-3.5 rounded-full bg-surface-alt hover:bg-primary-light text-primary-dark border border-divider transition-colors flex items-center gap-2 text-xs font-semibold cursor-pointer"
            >
              <ScanLine className="w-4 h-4 text-primary" />
              <span className="hidden sm:inline">Scan cake</span>
            </button>
            {cartCount > 0 && (
              <Link
                to="/cart"
                className="h-9 px-3.5 rounded-full bg-primary hover:bg-primary-hover text-white transition-colors hidden sm:inline-flex items-center gap-2 text-xs font-semibold tabular-nums"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>
                  {cartCount} {cartCount === 1 ? "cake" : "cakes"}
                </span>
                <span className="text-primary-border">|</span>
                <span>₹{cartTotal}</span>
              </Link>
            )}
          </>
        }
      />

      <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-4 sm:pt-6 space-y-6">
        {/* Search & Category Navigation */}
        <div className="space-y-3">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted pointer-events-none" />
            <input
              type="text"
              placeholder="Search cakes, cheesecakes, pastries..."
              className="w-full bg-white border border-divider rounded-full pl-10 pr-10 py-2.5 text-sm text-foreground placeholder:text-muted focus:outline-none focus:border-primary transition-colors"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
            {searchTerm.length > 0 && (
              <button
                type="button"
                onClick={() => setSearchTerm("")}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-foreground rounded-full cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <nav
            aria-label="Menu categories"
            className="flex gap-5 overflow-x-auto border-b border-divider scrollbar-hide"
          >
            <button
              type="button"
              onClick={() => setSelectedCat("all")}
              className={`pb-3 pt-1 text-sm font-semibold shrink-0 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
                selectedCat === "all" || liveOnly
                  ? "border-primary text-primary-dark"
                  : "border-transparent text-secondary hover:text-foreground"
              }`}
            >
              <span>All cakes</span>
              <span className="text-xs text-muted tabular-nums">({menuItems.length})</span>
            </button>

            <button
              type="button"
              aria-pressed={liveOnly}
              onClick={() => setSelectedCat(liveOnly ? "all" : "live")}
              className={`shrink-0 pb-3 pt-1 border-b-2 cursor-pointer ${liveOnly ? "border-emerald-600" : "border-transparent"}`}
            >
              <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ${liveOnly ? "bg-emerald-700 text-white" : "bg-emerald-50 text-emerald-800 hover:bg-emerald-100"}`}>
                <span className="size-1.5 rounded-full bg-current" />
                Live only ({liveItems.length})
              </span>
            </button>

            {categories.map((cat) => {
              const count = menuItems.filter((i) => String(i.categoryId) === String(cat.id)).length;
              const isSelected = String(selectedCat) === String(cat.id);
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCat(cat.id)}
                  className={`pb-3 pt-1 text-sm font-semibold shrink-0 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
                    isSelected
                      ? "border-primary text-primary-dark"
                      : "border-transparent text-secondary hover:text-foreground"
                  }`}
                >
                  <span>{cat.name}</span>
                  <span className="text-xs text-muted tabular-nums">({count})</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Menu Content */}
        {!loading && isConnected === false && menuItems.length === 0 ? (
          <div className="bg-white rounded-3xl p-10 text-center border border-divider my-6">
            <div className="w-14 h-14 rounded-2xl bg-danger-light text-danger flex items-center justify-center mx-auto mb-3.5">
              <WifiOff className="w-6 h-6" />
            </div>
            <h3 className="font-display font-semibold text-lg text-foreground">
              Studio kitchen unreachable
            </h3>
            <p className="text-sm text-secondary max-w-sm mx-auto mt-1.5 mb-5">
              We couldn&apos;t load today&apos;s menu from the kitchen server. Check your connection and try again.
            </p>
            <button
              onClick={async () => {
                const ok = await retryConnection();
                if (ok && refreshMenu) refreshMenu();
              }}
              disabled={isChecking}
              type="button"
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-danger hover:opacity-90 active:scale-95 text-white rounded-full text-xs font-semibold transition-all cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? "animate-spin" : ""}`} />
              <span>{isChecking ? "Checking..." : "Try again"}</span>
            </button>
          </div>
        ) : categorySections.length === 0 ? (
          <div className="bg-white rounded-3xl p-12 text-center border border-divider my-6">
            <div className="w-14 h-14 rounded-2xl bg-primary-soft text-primary flex items-center justify-center mx-auto mb-3.5">
              <CakeSlice className="w-7 h-7" />
            </div>
            <h3 className="font-display font-semibold text-lg text-foreground">
              {liveOnly && !searchTerm ? "No cakes ready for pickup" : "No cakes match that search"}
            </h3>
            <p className="text-sm text-secondary mt-1 max-w-sm mx-auto">
              {searchTerm
                ? `Nothing matched "${searchTerm}". Clear the search or switch category to see all bakes.`
                : liveOnly ? "Check back soon or choose All cakes to order ahead." : "No bakes are listed in this category right now."}
            </p>
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm("")}
                className="mt-4 px-4 py-2 rounded-full bg-surface-alt hover:bg-primary-light text-primary-dark text-xs font-semibold transition-colors cursor-pointer"
              >
                Clear search
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-10 pt-1">
            {categorySections.map((sec) => (
              <section key={sec.category.id} className="space-y-4">
                <div className="flex items-baseline justify-between gap-3 border-b border-divider pb-2.5">
                  <h2 className="font-display font-semibold text-xl sm:text-2xl text-foreground tracking-tight">
                    {sec.category.name}
                  </h2>
                  <span className="text-xs font-medium text-secondary tabular-nums shrink-0">
                    {sec.items.length} {sec.items.length === 1 ? "bake" : "bakes"}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:gap-5">
                  {sec.items.map((item) => (
                    <MenuItemCard
                      key={item.id}
                      item={item}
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

      <ItemDetailModal
        key={selectedDetailItem?.id || "closed"}
        item={detail}
        initialWeight={selectedDetailItem?.weight}
        isOpen={Boolean(detail)}
        onClose={() => setSelectedDetailItem(null)}
        categories={categories}
      />

      {isCakeSearchOpen && <CakeSearchModal onClose={() => setIsCakeSearchOpen(false)} />}

      {/* Floating Bottom Cart Dock */}
      {cartCount > 0 && (
        <div className="fixed bottom-4 left-4 right-4 max-w-xl mx-auto z-40 animate-in slide-in-from-bottom-4">
          <button
            type="button"
            onClick={() => navigate("/cart")}
            className="w-full bg-primary hover:bg-primary-hover text-white rounded-2xl p-3.5 sm:px-5 shadow-[0_12px_32px_rgba(23,11,40,0.3)] flex items-center justify-between gap-3 transition-all active:scale-[0.99] border border-gold/40 cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <ShoppingBag className="w-5 h-5 text-gold-light" />
              </div>
              <div className="text-left min-w-0">
                <div className="flex items-baseline gap-2.5 tabular-nums">
                  <span className="text-base font-bold text-white">₹{cartTotal}</span>
                  <span className="text-xs font-medium text-primary-border">
                    {cartCount} {cartCount === 1 ? "cake" : "cakes"}
                  </span>
                </div>
                <p className="text-xs text-primary-light/85 truncate max-w-[210px] sm:max-w-[300px]">
                  {cart.map((c) => `${c.quantity}× ${c.name}${c.variant ? ` (${c.variant})` : ""}`).join(", ")}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 bg-white text-primary-dark font-semibold text-xs px-4 py-2.5 rounded-full shrink-0">
              <span>View cart</span>
              <ChevronRight className="w-4 h-4 text-primary" />
            </div>
          </button>
        </div>
      )}
    </div>
  );
};
