// webMenu/src/pages/OrderTrackingPage.jsx
import React, { useState, useEffect } from "react";
import { useParams, Link } from "react-router-dom";
import { CheckCircle2, Clock, ChefHat, Sparkles, ArrowLeft, RefreshCw, Gift, XCircle, Calendar } from "lucide-react";
import { fetchOrderStatus } from "../api";
import { StatusBadge } from "../components/StatusBadge";

export const OrderTrackingPage = () => {
  const { orderId } = useParams();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Initial fetch and 2.5s polling loop (survives page reload)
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
    { key: "pending", label: "Order Received", sub: "Sent to Lavino bakery kitchen", icon: Clock },
    { key: "cooking", label: "Baking in Oven", sub: "Chefs baking your cake with love", icon: ChefHat },
    { key: "completed", label: "Baked & Ready", sub: "Decorated & ready for pickup", icon: Sparkles },
    { key: "delivered", label: "Delivered", sub: "Enjoy your treat!", icon: CheckCircle2 },
  ];

  const getStepIndex = (status) => {
    if (status === "pending") return 0;
    if (status === "cooking" || status === "preparing") return 1;
    if (status === "completed" || status === "served") return 2;
    if (status === "delivered") return 3;
    return 0;
  };

  const isCancelled = order?.status === "cancelled";
  const activeIndex = order ? getStepIndex(order.status) : 0;
  const displayOrderNumber = order?.orderNumber || order?.orderNo?.replace("ORD-", "") || "101";

  if (loading) {
    return (
      <div className="min-h-screen bg-canvas flex flex-col items-center justify-center p-4">
        <RefreshCw className="w-8 h-8 text-primary animate-spin mb-3" />
        <p className="text-sm font-bold text-secondary">Connecting to Lavino Kitchen...</p>
        <p className="text-xs text-muted mt-1">Retrieving order #{orderId}</p>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="min-h-screen bg-canvas flex flex-col items-center justify-center p-4 text-center">
        <div className="bg-white rounded-3xl p-8 max-w-sm w-full border border-divider-light shadow-[0_1px_3px_rgba(26,16,43,0.05)]">
          <div className="w-16 h-16 rounded-2xl bg-primary-light text-primary flex items-center justify-center mx-auto mb-3">
            <Gift className="w-8 h-8" />
          </div>
          <h2 className="text-lg font-black text-foreground">Order Not Found</h2>
          <p className="text-xs text-secondary mt-1 mb-6">
            We couldn&apos;t retrieve the order details. It may have expired or been removed.
          </p>
          <Link
            to="/"
            className="w-full py-3 bg-primary hover:bg-primary-hover text-white font-extrabold text-sm rounded-xl inline-block"
          >
            Return to Menu
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-canvas text-foreground pb-20">
      {/* Top Banner Header matching menuApp OrderCard / OrderDetailModal */}
      <header className="bg-gradient-to-r from-primary via-primary-hover to-primary-dark text-white shadow-[0_4px_16px_rgba(26,16,43,0.18)] sticky top-0 z-30">
        <div className="max-w-xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to="/"
              className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 flex items-center justify-center transition-colors text-white shrink-0"
              title="Return to Menu"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="bg-white text-primary-dark px-2 py-0.5 rounded-md text-[11px] font-extrabold tracking-[0.2px]">
                  Order #{displayOrderNumber}
                </span>
                <span className="text-xs font-semibold text-primary-border truncate">
                  {order.orderNo || `ORD-${displayOrderNumber}`}
                </span>
              </div>
              <p className="text-[11px] text-primary-light/90 mt-0.5 font-medium">
                Live Order Status • Lavino Cake Studio
              </p>
            </div>
          </div>

          <div className="text-right shrink-0">
            <span className="inline-flex items-center gap-1 bg-white/15 border border-white/20 px-2 py-0.5 rounded-md text-[11px] font-bold text-white">
              <Calendar className="w-3 h-3" />
              <span>{order.date || order.table || "Takeaway"}</span>
            </span>
            <p className="text-[10px] text-primary-light/85 mt-0.5">
              {new Date(order.startTime || Date.now()).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </p>
          </div>
        </div>
      </header>

      {/* Main Tracking Content */}
      <main className="max-w-xl mx-auto px-4 pt-4 space-y-4">
        {/* Live Stepper Tracker Card */}
        <div className="bg-white rounded-2xl p-5 sm:p-6 border border-divider-light shadow-[0_1px_3px_rgba(26,16,43,0.05)] space-y-5">
          <div className="flex items-center justify-between border-b border-divider-light pb-3">
            <div>
              <h2 className="font-extrabold text-base text-foreground">Bakery Progress</h2>
              <p className="text-xs text-muted">Updates live from the cake kitchen</p>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status={order.status} size="small" />
              {!isCancelled && (
                <div className="flex items-center gap-1.5 bg-[#ECFDF5] border border-[#A7F3D0] text-[#047857] px-2.5 py-0.5 rounded-full text-[11px] font-extrabold">
                  <span className="w-1.5 h-1.5 rounded-full bg-success animate-ping" />
                  <span>LIVE</span>
                </div>
              )}
            </div>
          </div>

          {isCancelled ? (
            <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-4 flex items-start gap-3">
              <XCircle className="w-5 h-5 text-danger shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-sm text-[#B91C1C]">Order Cancelled</p>
                <p className="text-xs text-[#B91C1C]/85 mt-0.5">
                  This order was cancelled. Please contact Lavino Cake Studio if you need assistance.
                </p>
              </div>
            </div>
          ) : (
            /* Stepper Progress */
            <div className="relative pl-1">
              {steps.map((step, idx) => {
                const isPast = idx < activeIndex;
                const isCurrent = idx === activeIndex;
                const IconComp = step.icon;

                return (
                  <div key={step.key} className="flex items-start gap-4 mb-6 last:mb-0 relative">
                    {/* Connecting Vertical Line */}
                    {idx < steps.length - 1 && (
                      <div
                        className={`absolute left-4 top-8 w-0.5 h-10 -ml-px ${
                          idx < activeIndex ? "bg-primary" : "bg-divider"
                        }`}
                      />
                    )}

                    {/* Icon Circle */}
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 z-10 transition-all ${
                        isCurrent
                          ? "bg-primary text-white ring-4 ring-primary-light scale-110 shadow-md"
                          : isPast
                          ? "bg-success text-white"
                          : "bg-surface-alt text-muted border border-divider"
                      }`}
                    >
                      <IconComp className="w-4 h-4" />
                    </div>

                    {/* Label */}
                    <div className="pt-0.5">
                      <p
                        className={`text-sm ${
                          isCurrent
                            ? "text-primary-dark font-extrabold"
                            : isPast
                            ? "text-foreground font-bold"
                            : "text-muted font-semibold"
                        }`}
                      >
                        {step.label}
                      </p>
                      <p className="text-xs text-muted mt-0.5">{step.sub}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Order Details & Items Card matching menuApp OrderCard */}
        <div className="bg-white rounded-2xl p-5 sm:p-6 border border-divider-light shadow-[0_1px_3px_rgba(26,16,43,0.05)] space-y-3.5">
          <div className="flex justify-between items-center border-b border-divider-light pb-2.5">
            <h3 className="font-extrabold text-sm text-foreground">Order Items</h3>
            <span className="text-[11px] font-bold text-secondary bg-surface-alt border border-divider-light px-2.5 py-0.5 rounded-full">
              {order.items?.length || 0} {order.items?.length === 1 ? "item" : "items"}
            </span>
          </div>

          <div className="bg-surface-alt rounded-xl px-3.5 py-2 divide-y divide-divider-light">
            {order.items?.map((it, idx) => (
              <div key={idx} className="py-2.5 flex justify-between items-center text-sm gap-2">
                <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                  <span className="font-extrabold text-primary-dark mr-1">{it.qty}×</span>
                  <span className="font-semibold text-foreground">{it.name}</span>
                  {it.variant && (
                    <span className="bg-primary-light text-primary-dark text-[10px] font-extrabold px-1.5 py-0.5 rounded border border-primary-border-strong">
                      {it.variant}
                    </span>
                  )}
                </div>
                <span className="font-bold text-secondary shrink-0">₹{it.price * it.qty}</span>
              </div>
            ))}
          </div>

          {/* Special Inscription Notes if present (matches OrderCard notesBanner) */}
          {order.notes ? (
            <div className="bg-primary-soft p-3 rounded-xl border border-primary-border text-xs text-primary-dark flex items-start gap-2">
              <Sparkles className="w-4 h-4 text-accent shrink-0 mt-0.5" />
              <div>
                <span className="font-bold">Cake Inscription / Notes: </span>
                <span>{order.notes}</span>
              </div>
            </div>
          ) : null}

          <div className="border-t border-divider-light pt-3 flex justify-between items-center text-base font-black text-foreground">
            <span className="text-xs font-bold uppercase tracking-wider text-muted">Total Bill</span>
            <span className="text-primary-dark text-lg font-extrabold">₹{order.total}</span>
          </div>
        </div>

        {/* Store & Customer Info Card */}
        <div className="bg-white rounded-2xl p-5 border border-divider-light shadow-[0_1px_3px_rgba(26,16,43,0.05)] text-xs space-y-2.5">
          <div className="flex items-center justify-between text-secondary">
            <span>Customer Name</span>
            <span className="font-bold text-foreground">{order.name}</span>
          </div>
          <div className="flex items-center justify-between text-secondary">
            <span>Contact Phone</span>
            <span className="font-bold text-foreground">{order.phone}</span>
          </div>
          {(order.date || order.time) && (
            <div className="flex items-center justify-between text-secondary">
              <span>Pickup Date &amp; Time</span>
              <span className="font-bold text-primary-dark bg-primary-light border border-primary-border px-2 py-0.5 rounded-md">
                {order.date || "Today"} • {order.time || "ASAP"}
              </span>
            </div>
          )}
          <div className="flex items-center justify-between text-secondary">
            <span>Bakery Location</span>
            <span className="font-bold text-primary-dark">Lavino Cake Studio, Cherupuzha</span>
          </div>
        </div>

        {/* Back to Menu Action */}
        <div className="pt-1">
          <Link
            to="/"
            className="w-full py-3.5 bg-primary hover:bg-primary-hover text-white font-extrabold text-sm rounded-2xl shadow-[0_3px_10px_rgba(62,15,141,0.22)] transition-all active:scale-95 flex items-center justify-center gap-2"
          >
            <Gift className="w-4 h-4" />
            <span>Order More / Return to Menu</span>
          </Link>
        </div>
      </main>
    </div>
  );
};
