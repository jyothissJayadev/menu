// webMenu/src/pages/OrderTrackingPage.jsx
import React, { useState, useEffect } from "react";
import { useParams, Link } from "react-router-dom";
import { CheckCircle2, Clock, ChefHat, Sparkles, ArrowLeft, CakeSlice, XCircle, Calendar } from "lucide-react";
import { fetchOrderStatus } from "../api";
import { StatusBadge } from "../components/StatusBadge";
import { LavinoLoadingScreen } from "../components/LavinoLoadingScreen";

export const OrderTrackingPage = () => {
  const { orderId } = useParams();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!orderId) return;

    let isMounted = true;
    async function loadOrder() {
      try {
        const data = await fetchOrderStatus(orderId);
        if (data && isMounted) {
          setOrder(data);
          setError(null);
        } else if (isMounted) {
          setError("Order not found");
        }
      } catch (err) {
        if (isMounted) setError(err.message || "Failed to load order");
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    loadOrder();

    const interval = setInterval(loadOrder, 2500);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [orderId]);

  const steps = [
    { key: "pending", label: "Order received", sub: "Sent to the Lavino kitchen counter", icon: Clock },
    { key: "cooking", label: "Baking in oven", sub: "Prepared fresh by our pastry chefs", icon: ChefHat },
    { key: "completed", label: "Baked and ready", sub: "Packed and waiting for pickup", icon: Sparkles },
    { key: "delivered", label: "Picked up", sub: "Order collected from the studio", icon: CheckCircle2 },
  ];

  const getStepIndex = (status) => {
    if (status === "pending") return 0;
    if (status === "cooking" || status === "preparing") return 1;
    if (status === "ready" || status === "completed" || status === "served") return 2;
    if (status === "delivered") return 3;
    return 0;
  };

  const isCancelled = order?.status === "cancelled";
  const activeIndex = order ? getStepIndex(order.status) : 0;
  const displayOrderNumber = order?.orderNumber || order?.orderNo?.replace("ORD-", "") || "101";

  if (loading) {
    return <LavinoLoadingScreen subtitle={`Connecting to kitchen for #${orderId}`} />;
  }

  if (error || !order) {
    return (
      <div className="min-h-screen bg-canvas flex flex-col items-center justify-center p-4 text-center">
        <div className="bg-white rounded-3xl p-8 max-w-sm w-full border border-divider">
          <div className="w-14 h-14 rounded-2xl bg-primary-soft text-primary flex items-center justify-center mx-auto mb-4">
            <CakeSlice className="w-7 h-7" />
          </div>
          <h2 className="font-display text-xl font-semibold text-foreground">Order not found</h2>
          <p className="text-sm text-secondary mt-1.5 mb-6 leading-relaxed">
            We couldn&apos;t load that order. Check the link or return to the studio menu.
          </p>
          <Link
            to="/"
            className="w-full py-3 bg-primary hover:bg-primary-hover text-white font-semibold text-sm rounded-full inline-block transition-colors"
          >
            Back to menu
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-canvas text-foreground pb-16">
      <header className="bg-primary text-white border-b border-gold/30 sticky top-0 z-30">
        <div className="max-w-xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to="/"
              className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 flex items-center justify-center transition-colors text-white shrink-0"
              title="Back to menu"
              aria-label="Back to menu"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="bg-white text-primary-dark px-2.5 py-0.5 rounded-full text-xs font-bold tabular-nums">
                  Order #{displayOrderNumber}
                </span>
                <span className="text-xs font-medium text-primary-border truncate tabular-nums">
                  {order.orderNo || `ORD-${displayOrderNumber}`}
                </span>
              </div>
              <p className="text-xs text-primary-light/85 mt-0.5">
                Live kitchen status
              </p>
            </div>
          </div>

          <div className="text-right shrink-0">
            <span className="inline-flex items-center gap-1.5 bg-white/15 border border-white/20 px-2.5 py-1 rounded-full text-xs font-semibold text-white">
              <Calendar className="w-3 h-3 text-gold-light" />
              <span>{order.date || order.table || "Takeaway"}</span>
            </span>
            <p className="text-[11px] text-primary-border mt-1 tabular-nums">
              {new Date(order.startTime || Date.now()).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </p>
          </div>
        </div>
      </header>

      <main className="max-w-xl mx-auto px-4 sm:px-6 pt-5 space-y-4">
        {/* Progress Stepper */}
        <section className="bg-white rounded-2xl p-5 sm:p-6 border border-divider space-y-5">
          <div className="flex items-center justify-between gap-3 border-b border-divider-light pb-3.5">
            <div>
              <h2 className="font-display font-semibold text-lg text-foreground">Bakery progress</h2>
              <p className="text-xs text-secondary mt-0.5">Updates automatically from our kitchen</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <StatusBadge status={order.status} size="small" />
              {!isCancelled && (
                <div className="flex items-center gap-1.5 bg-success-light border border-success/25 text-success px-2.5 py-0.5 rounded-full text-xs font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-success animate-pulse" />
                  <span>Live</span>
                </div>
              )}
            </div>
          </div>

          {isCancelled ? (
            <div className="bg-danger-light border border-danger/25 rounded-2xl p-4 flex items-start gap-3">
              <XCircle className="w-5 h-5 text-danger shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-sm text-danger">Order cancelled</p>
                <p className="text-xs text-danger/85 mt-1 leading-relaxed">
                  This order was cancelled. Contact Lavino Cake Studio in Cherupuzha if you need help.
                </p>
              </div>
            </div>
          ) : (
            <div className="relative pl-1">
              {steps.map((step, idx) => {
                const isPast = idx < activeIndex;
                const isCurrent = idx === activeIndex;
                const IconComp = step.icon;

                return (
                  <div key={step.key} className="flex items-start gap-4 mb-6 last:mb-0 relative">
                    {idx < steps.length - 1 && (
                      <div
                        className={`absolute left-4 top-8 w-0.5 h-10 -ml-px ${
                          idx < activeIndex ? "bg-primary" : "bg-divider"
                        }`}
                      />
                    )}

                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 z-10 transition-all ${
                        isCurrent
                          ? "bg-primary text-white ring-4 ring-primary-light shadow-sm"
                          : isPast
                          ? "bg-success text-white"
                          : "bg-surface-alt text-muted border border-divider"
                      }`}
                    >
                      <IconComp className="w-4 h-4" />
                    </div>

                    <div className="pt-0.5">
                      <p
                        className={`text-sm ${
                          isCurrent
                            ? "text-primary-dark font-bold"
                            : isPast
                            ? "text-foreground font-semibold"
                            : "text-muted font-medium"
                        }`}
                      >
                        {step.label}
                      </p>
                      <p className="text-xs text-secondary mt-0.5">{step.sub}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Order Items */}
        <section className="bg-white rounded-2xl p-5 sm:p-6 border border-divider space-y-4">
          <div className="flex justify-between items-center border-b border-divider-light pb-3">
            <h3 className="font-display font-semibold text-lg text-foreground">Order items</h3>
            <span className="text-xs font-medium text-secondary tabular-nums">
              {order.items?.length || 0} {order.items?.length === 1 ? "item" : "items"}
            </span>
          </div>

          <div className="divide-y divide-divider-light">
            {order.items?.map((it, idx) => (
              <div key={idx} className="py-3 flex justify-between items-start text-sm gap-3">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <span className="font-bold text-primary-dark tabular-nums shrink-0">{it.qty}×</span>
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    <span className="font-medium text-foreground">{it.name}</span>
                    {it.variant && (
                      <span className="bg-surface-alt text-primary-dark text-xs font-semibold px-2 py-0.5 rounded-full border border-divider">
                        {it.variant}
                      </span>
                    )}
                  </div>
                </div>
                <span className="font-semibold text-foreground shrink-0 tabular-nums">
                  ₹{it.price * it.qty}
                </span>
              </div>
            ))}
          </div>

          {order.notes ? (
            <div className="bg-primary-soft p-3.5 rounded-xl border border-primary-border text-xs text-primary-dark flex items-start gap-2.5">
              <Sparkles className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold">Message on cake: </span>
                <span>{order.notes}</span>
              </div>
            </div>
          ) : null}

          <div className="border-t border-dashed border-divider pt-3.5 flex justify-between items-baseline">
            <span className="text-sm font-medium text-secondary">Total bill</span>
            <span className="font-display text-2xl font-semibold text-primary-dark tabular-nums">
              ₹{order.total}
            </span>
          </div>
        </section>

        {/* Pickup & Customer Info */}
        <section className="bg-white rounded-2xl p-5 border border-divider text-xs space-y-3">
          <div className="flex items-center justify-between text-secondary">
            <span>Customer</span>
            <span className="font-semibold text-foreground">{order.name}</span>
          </div>
          <div className="flex items-center justify-between text-secondary">
            <span>Phone</span>
            <span className="font-semibold text-foreground tabular-nums">{order.phone}</span>
          </div>
          {(order.date || order.time) && (
            <div className="flex items-center justify-between text-secondary">
              <span>Pickup slot</span>
              <span className="font-semibold text-primary-dark bg-primary-soft border border-primary-border px-2.5 py-0.5 rounded-full">
                {order.time && order.time !== "ASAP" ? (order.date || "Today") + " at " + order.time : "Takeaway"}
              </span>
            </div>
          )}
          <div className="flex items-center justify-between text-secondary">
            <span>Studio location</span>
            <span className="font-semibold text-foreground">Lavino Cake Studio, Cherupuzha</span>
          </div>
        </section>

        <div className="pt-1">
          <Link
            to="/"
            className="w-full py-3.5 bg-primary hover:bg-primary-hover text-white font-semibold text-sm rounded-full transition-all active:scale-[0.99] flex items-center justify-center gap-2"
          >
            <CakeSlice className="w-4 h-4" />
            <span>Browse the menu</span>
          </Link>
        </div>
      </main>
    </div>
  );
};
