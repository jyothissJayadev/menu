// webMenu/src/pages/CheckoutPage.jsx
import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Calendar,
  AlertTriangle,
  Check,
  User,
  Phone,
  Sparkles,
} from "lucide-react";
import { useCart } from "../context/CartContext";
import { createOrder } from "../api";
import { AppHeader } from "../components/AppHeader";
import { BookingDateTimeModal } from "../components/BookingDateTimeModal";

const extract10Digits = (val) => {
  if (!val) return "";
  let digits = String(val).replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  return digits.slice(0, 10);
};

const isValidIndianMobile = (p) => /^[6-9]\d{9}$/.test(p);

const formatDisplayDate = (dateStr) => {
  if (!dateStr) return "";
  try {
    const [year, month, day] = dateStr.split("-").map(Number);
    const d = new Date(year, month - 1, day);
    const weekday = d.toLocaleDateString("en-IN", { weekday: "short" });
    const monthName = d.toLocaleDateString("en-IN", { month: "short" });
    return `${weekday} ${day}-${monthName}`;
  } catch {
    return dateStr;
  }
};

export const CheckoutPage = () => {
  const { cart, cartTotal, cartCount, clearCart, customerDetails, setCustomerDetails } =
    useCart();
  const navigate = useNavigate();

  const [name, setName] = useState(customerDetails.name || "");
  const [phone, setPhone] = useState(() => extract10Digits(customerDetails.phone || ""));
  const [pickupMode, setPickupMode] = useState(""); // "" | "now" | "schedule"
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedTime, setSelectedTime] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [notes, setNotes] = useState(customerDetails.notes || "");
  const [focusedField, setFocusedField] = useState(null);
  const [isPlacing, setIsPlacing] = useState(false);
  const [validationError, setValidationError] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);

  const handleNameChange = (val) => {
    setName(val);
    if (validationError) setValidationError(null);
    setCustomerDetails((prev) => ({ ...prev, name: val }));
  };

  const handlePhoneChange = (raw) => {
    const cleaned = extract10Digits(raw);
    setPhone(cleaned);
    if (validationError) setValidationError(null);
    setCustomerDetails((prev) => ({
      ...prev,
      phone: cleaned ? `+91 ${cleaned}` : "",
    }));
  };

  const handleNotesChange = (val) => {
    setNotes(val);
    setCustomerDetails((prev) => ({ ...prev, notes: val }));
  };

  const handleModeSelect = (mode) => {
    if (validationError) setValidationError(null);
    if (mode === "now") {
      setPickupMode("now");
      setSelectedDate("");
      setSelectedTime("");
      return;
    }
    setModalOpen(true);
  };

  const handleModalConfirm = (dateStr, timeStr) => {
    setPickupMode("schedule");
    setSelectedDate(dateStr);
    setSelectedTime(timeStr);
    setValidationError(null);
    setModalOpen(false);
  };

  const handleConfirmOrder = async (e) => {
    e.preventDefault();
    if (cart.length === 0) {
      setValidationError("Your cart is empty. Please add cakes to place an order.");
      return;
    }
    if (!name.trim()) {
      setValidationError("Please enter your name.");
      return;
    }
    if (!phone.trim() || !isValidIndianMobile(phone)) {
      setValidationError("Please enter a valid 10-digit Indian mobile number.");
      return;
    }
    if (!pickupMode) {
      setValidationError("Please choose Now or Schedule for pickup.");
      return;
    }
    if (pickupMode === "schedule" && (!selectedDate || !selectedTime)) {
      setValidationError("Please select your pickup date and time.");
      return;
    }

    setIsPlacing(true);
    setValidationError(null);
    setErrorMessage(null);
    try {
      const resolvedDate =
        pickupMode === "now" ? "Today" : formatDisplayDate(selectedDate);
      const resolvedTime = pickupMode === "now" ? "ASAP" : selectedTime;

      const payload = {
        name: name.trim(),
        phone: `+91 ${phone.trim()}`,
        date: resolvedDate,
        time: resolvedTime,
        table: "Takeaway",
        notes: notes.trim(),
        items: cart.map((i) => ({
          itemId: i.originalItemId || i.id,
          name: i.name,
          variant: i.variant || (i.selectedVariant ? i.selectedVariant.weight : ""),
          qty: i.quantity,
          price: i.price,
          addons: [],
        })),
      };

      const createdOrder = await createOrder(payload);
      if (createdOrder) {
        setCustomerDetails((prev) => ({
          ...prev,
          name: name.trim(),
          phone: `+91 ${phone.trim()}`,
          notes: "",
        }));
        clearCart();
        navigate(`/order/${createdOrder._id}`, { replace: true });
      }
    } catch (err) {
      const msg = err.message || "Failed to place order. Please try again.";
      setErrorMessage(msg);
      setIsPlacing(false);
    }
  };

  const nameActive = focusedField === "name" || name.length > 0;
  const phoneActive = focusedField === "phone" || phone.length > 0;
  const notesActive = focusedField === "notes" || notes.length > 0;
  const hasScheduledSlot = pickupMode === "schedule" && Boolean(selectedDate && selectedTime);
  const pickupActive = pickupMode === "now" || hasScheduledSlot;
  const pickupDisplay =
    pickupMode === "now"
      ? "Today • ASAP"
      : hasScheduledSlot
      ? `${formatDisplayDate(selectedDate)} • ${selectedTime}`
      : "";

  return (
    <div className="min-h-screen bg-canvas text-foreground pb-8">
      <AppHeader
        title="Checkout"
        subtitle="Lavino Cake Studio • Pickup Order"
        backTo="/cart"
        backLabel="Return to Cart"
        maxWidthClass="max-w-md"
        rightSlot={
          <span className="text-xs font-black bg-primary-light text-primary-dark border border-primary-border px-2.5 py-1 rounded-full">
            ₹{cartTotal}
          </span>
        }
      />

      <main className="max-w-md mx-auto px-4 pt-3 space-y-3">
        {/* Compact 1-Line Order Summary */}
        {cart.length > 0 ? (
          <div className="bg-white rounded-xl px-3.5 py-2 border border-divider-light shadow-[0_1px_3px_rgba(26,16,43,0.05)] flex items-center justify-between gap-2 text-xs">
            <div className="truncate">
              <span className="font-extrabold text-foreground">
                {cartCount} {cartCount === 1 ? "item" : "items"}:
              </span>{" "}
              <span className="text-secondary font-medium">
                {cart.map((c) => `${c.quantity}x ${c.name}`).join(", ")}
              </span>
            </div>
            <span className="font-black text-primary-dark shrink-0">₹{cartTotal}</span>
          </div>
        ) : (
          <div className="bg-white rounded-xl px-3.5 py-2.5 border border-divider-light shadow-[0_1px_3px_rgba(26,16,43,0.05)] flex items-center justify-between text-xs">
            <span className="text-secondary font-medium">Your cart is empty</span>
            <Link to="/" className="font-bold text-primary-dark hover:text-primary underline">
              Browse Menu
            </Link>
          </div>
        )}

        <form onSubmit={handleConfirmOrder} className="space-y-3.5">
          {/* Unified Single Stacked Input Card */}
          <div className="bg-white rounded-2xl border border-divider shadow-[0_2px_10px_rgba(26,16,43,0.06)] overflow-hidden">
            {/* Top Accent Strip */}
            <div className="bg-primary text-white text-[11px] font-bold tracking-wide text-center py-1.5 px-3">
              Freshly baked for pickup • Lavino Cake Studio
            </div>

            <div className="divide-y divide-divider-light">
              {/* Row 1: Floating Label Name Input */}
              <label
                htmlFor="checkout-name"
                className="flex items-center gap-3 px-4 h-15 cursor-text focus-within:bg-primary-soft/35 transition-colors"
              >
                <User className="w-4.5 h-4.5 text-secondary shrink-0" />
                <div className="relative flex-1 h-full">
                  <span
                    className={`pointer-events-none absolute left-0 transition-all duration-150 ${
                      nameActive
                        ? "top-2 text-[11px] font-semibold text-secondary"
                        : "top-1/2 -translate-y-1/2 text-sm font-medium text-muted"
                    }`}
                  >
                    Your Name
                  </span>
                  <input
                    id="checkout-name"
                    type="text"
                    autoComplete="name"
                    value={name}
                    onFocus={() => setFocusedField("name")}
                    onBlur={() => setFocusedField(null)}
                    onChange={(e) => handleNameChange(e.target.value)}
                    className="w-full h-full bg-transparent pt-5 pb-1.5 text-sm font-bold text-foreground focus:outline-none"
                  />
                </div>
              </label>

              {/* Row 2: Floating Label Phone Input */}
              <label
                htmlFor="checkout-phone"
                className="flex items-center gap-3 px-4 h-15 cursor-text focus-within:bg-primary-soft/35 transition-colors"
              >
                <Phone className="w-4.5 h-4.5 text-secondary shrink-0" />
                <div className="relative flex-1 h-full flex items-end pb-1.5">
                  <span
                    className={`pointer-events-none absolute left-0 transition-all duration-150 ${
                      phoneActive
                        ? "top-2 text-[11px] font-semibold text-secondary"
                        : "top-1/2 -translate-y-1/2 text-sm font-medium text-muted"
                    }`}
                  >
                    Phone Number
                  </span>
                  <div className="flex items-center w-full pt-4">
                    {phoneActive && (
                      <span className="text-sm font-extrabold text-primary-dark mr-1.5 select-none shrink-0">
                        +91
                      </span>
                    )}
                    <input
                      id="checkout-phone"
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel-national"
                      maxLength={10}
                      value={phone}
                      onFocus={() => setFocusedField("phone")}
                      onBlur={() => setFocusedField(null)}
                      onChange={(e) => handlePhoneChange(e.target.value)}
                      className="w-full bg-transparent text-sm font-bold text-foreground tracking-wide focus:outline-none"
                    />
                  </div>
                </div>
                {phone.length === 10 && isValidIndianMobile(phone) && (
                  <Check className="w-4 h-4 text-success stroke-[3] shrink-0" />
                )}
              </label>

              {/* Row 3: Pickup Date & Time with Now / Schedule Pills */}
              <div className="flex items-center justify-between gap-2.5 px-4 min-h-15 py-2">
                <button
                  type="button"
                  onClick={() => handleModeSelect("schedule")}
                  className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                >
                  <Calendar className="w-4.5 h-4.5 text-secondary shrink-0" />
                  <div className="min-w-0 flex-1">
                    {pickupActive ? (
                      <>
                        <p className="text-[11px] font-semibold text-secondary leading-tight">
                          Pickup Date &amp; Time
                        </p>
                        <p className="text-sm font-extrabold text-foreground truncate mt-0.5">
                          {pickupDisplay}
                        </p>
                      </>
                    ) : (
                      <p className="text-sm font-medium text-muted truncate">
                        Pickup Date &amp; Time
                      </p>
                    )}
                  </div>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleModeSelect("now")}
                    className={`px-3 py-1.5 rounded-full text-xs font-extrabold transition-all cursor-pointer ${
                      pickupMode === "now"
                        ? "bg-primary text-white shadow-xs"
                        : "bg-primary-light/80 hover:bg-primary-light text-primary-dark"
                    }`}
                  >
                    Now
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModeSelect("schedule")}
                    className={`px-3 py-1.5 rounded-full text-xs font-extrabold transition-all cursor-pointer ${
                      hasScheduledSlot
                        ? "bg-primary text-white shadow-xs"
                        : "bg-primary-light/80 hover:bg-primary-light text-primary-dark"
                    }`}
                  >
                    Schedule
                  </button>
                </div>
              </div>

              {/* Row 4: Floating Label Cake Writing Input */}
              <label
                htmlFor="checkout-notes"
                className="flex items-center gap-3 px-4 h-15 cursor-text focus-within:bg-primary-soft/35 transition-colors"
              >
                <Sparkles className="w-4.5 h-4.5 text-secondary shrink-0" />
                <div className="relative flex-1 h-full">
                  <span
                    className={`pointer-events-none absolute left-0 transition-all duration-150 ${
                      notesActive
                        ? "top-2 text-[11px] font-semibold text-secondary"
                        : "top-1/2 -translate-y-1/2 text-sm font-medium text-muted"
                    }`}
                  >
                    Writing on Cake (Optional)
                  </span>
                  <input
                    id="checkout-notes"
                    type="text"
                    value={notes}
                    onFocus={() => setFocusedField("notes")}
                    onBlur={() => setFocusedField(null)}
                    onChange={(e) => handleNotesChange(e.target.value)}
                    className="w-full h-full bg-transparent pt-5 pb-1.5 text-sm font-bold text-foreground focus:outline-none"
                  />
                </div>
              </label>
            </div>
          </div>

          {validationError && (
            <div className="bg-danger-light/60 border border-danger/30 rounded-xl px-3.5 py-2.5 flex items-center gap-2 text-danger text-xs font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}

          {errorMessage && (
            <div className="bg-danger-light/60 border border-danger/30 rounded-xl p-3 flex items-start gap-2.5 text-danger text-xs">
              <AlertTriangle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Order Could Not Be Placed</p>
                <p className="mt-0.5 opacity-90">{errorMessage}</p>
              </div>
            </div>
          )}

          {/* Primary Pill CTA Button */}
          {cart.length === 0 ? (
            <Link
              to="/"
              className="w-full py-3.5 bg-primary hover:bg-primary-hover text-white font-extrabold rounded-full text-sm shadow-[0_4px_14px_rgba(62,15,141,0.28)] transition-all flex items-center justify-center text-center"
            >
              Browse Menu to Order
            </Link>
          ) : (
            <button
              type="submit"
              disabled={isPlacing}
              className="w-full py-3.5 bg-primary hover:bg-primary-hover disabled:opacity-50 text-white font-extrabold rounded-full text-sm shadow-[0_4px_14px_rgba(62,15,141,0.28)] transition-all active:scale-[0.99] flex items-center justify-center gap-2 cursor-pointer"
            >
              {isPlacing ? (
                <span>Placing Order...</span>
              ) : (
                <span>Place Order • ₹{cartTotal}</span>
              )}
            </button>
          )}
        </form>
      </main>

      {/* Date + Alarm Time Picker Modal */}
      {modalOpen && (
        <BookingDateTimeModal
          key={`${selectedDate || "empty"}-${selectedTime || "empty"}`}
          isOpen={modalOpen}
          initialDate={selectedDate}
          initialTime={selectedTime}
          initialStep="date"
          onClose={() => setModalOpen(false)}
          onConfirm={handleModalConfirm}
        />
      )}
    </div>
  );
};
