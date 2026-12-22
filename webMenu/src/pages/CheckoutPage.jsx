// webMenu/src/pages/CheckoutPage.jsx
import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Calendar,
  AlertTriangle,
  Check,
  User,
  Phone,
  PenLine,
} from "lucide-react";
import { useCart } from "../context/useCart";
import { createOrder } from "../api";
import { AppHeader } from "../components/AppHeader";
import { BookingDateTimeModal } from "../components/BookingDateTimeModal";

const normalizeMobile = (value) => {
  const digits = value.replace(/[\s()+-]/g, "");
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  return digits;
};

const isValidIndianMobile = (p) => /^[6-9]\d{9}$/.test(p);

const formatDisplayDate = (dateStr) => {
  if (!dateStr) return "";
  try {
    const [year, month, day] = dateStr.split("-").map(Number);
    const d = new Date(year, month - 1, day);
    const weekday = d.toLocaleDateString("en-IN", { weekday: "short" });
    const monthName = d.toLocaleDateString("en-IN", { month: "short" });
    return `${weekday} ${day} ${monthName}`;
  } catch {
    return dateStr;
  }
};

export const CheckoutPage = () => {
  const { menuItems, cart, cartTotal, cartCount, clearCart, customerDetails, setCustomerDetails } =
    useCart();
  const navigate = useNavigate();

  const [name, setName] = useState(customerDetails.name || "");
  const [phone, setPhone] = useState(() => normalizeMobile(String(customerDetails.phone || "")));
  const [pickupMode, setPickupMode] = useState(""); // "" | "now" | "schedule"
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedTime, setSelectedTime] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [notes, setNotes] = useState(customerDetails.notes || "");
  const [focusedField, setFocusedField] = useState(null);
  const [requestId] = useState(() => Date.now() + "-" + Math.random().toString(36).slice(2));
  const [isPlacing, setIsPlacing] = useState(false);
  const [validationError, setValidationError] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);

  const [choices, setChoices] = useState({});
  const [warning, setWarning] = useState("");
  const inventory = line => {
    const item = menuItems.find(i => i.id === (line.originalItemId || line.id));
    const weight = line.variant || line.selectedVariant?.weight;
    const match = weight ? item?.variants.concat(item.customWeights || []).find(v => v.weight === weight) : item;
    return { live: match?.stock || 0, baking: match?.bakingStock || 0 };
  };
  React.useEffect(() => {
    if (!warning) return;
    const timer = setTimeout(() => setWarning(""), 4000);
    return () => clearTimeout(timer);
  }, [warning]);

  const handleNameChange = (val) => {
    setName(val);
    if (validationError) setValidationError(null);
    setCustomerDetails((prev) => ({ ...prev, name: val }));
  };

  const handlePhoneChange = (raw) => {
    const cleaned = normalizeMobile(raw);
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

  const canTakeAway = () => {
    const unavailable = cart.filter(line => line.quantity > inventory(line).live);
    if (unavailable.length) {
      const names = unavailable.map(line => [line.name, line.variant].filter(Boolean).join(" "));
      setWarning("Not enough live stock for takeaway — " + names.join(", "));
      return false;
    }
    setWarning("");
    return true;
  };

  const handleModeSelect = (mode) => {
    if (validationError) setValidationError(null);
    if (mode === "now") {
      if (!canTakeAway()) return;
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
      setValidationError("Your cake box is empty. Add at least one cake before placing an order.");
      return;
    }
    if (!name.trim()) {
      setValidationError("Enter your name so our counter team knows who is picking up.");
      return;
    }
    if (!phone.trim() || !isValidIndianMobile(phone)) {
      setValidationError("Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.");
      return;
    }
    if (!pickupMode) {
      setValidationError("Choose Takeaway or Schedule to pick a date and time.");
      return;
    }
    if (pickupMode === "schedule" && (!selectedDate || !selectedTime)) {
      setValidationError("Select both a pickup date and time.");
      return;
    }

    if (pickupMode === "now" && !canTakeAway()) return;
    setIsPlacing(true);
    setValidationError(null);
    setErrorMessage(null);
    try {
      const resolvedDate =
        pickupMode === "now" ? "Today" : selectedDate;
      const resolvedTime = pickupMode === "now" ? "ASAP" : selectedTime;

      const payload = {
        requestId,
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
          useExisting: pickupMode === "now" || ((choices[i.id] ?? !notes.trim()) && Boolean(inventory(i).live + inventory(i).baking)),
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
      const msg = err.message || "Couldn't place your order. Please try again.";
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
      ? "Takeaway"
      : hasScheduledSlot
      ? `${formatDisplayDate(selectedDate)} at ${selectedTime}`
      : "";

  return (
    <div className="min-h-screen bg-canvas text-foreground pb-12">
      <AppHeader
        title="Pickup details"
        subtitle="Lavino Cake Studio, Cherupuzha"
        backTo="/cart"
        backLabel="Back to cart"
        maxWidthClass="max-w-lg"
        rightSlot={
          <span className="text-xs font-bold bg-primary-light text-primary-dark border border-primary-border px-3 py-1 rounded-full tabular-nums">
            ₹{cartTotal}
          </span>
        }
      />

      <main className="max-w-lg mx-auto px-4 sm:px-6 pt-5 space-y-4">
        {warning && <div role="alert" className="fixed top-20 inset-x-4 z-50 mx-auto max-w-md rounded-xl bg-red-700 text-white p-4">{warning}</div>}
        {/* Compact Order Summary */}
        {cart.length > 0 ? (
          <div className="bg-white rounded-2xl px-4 py-3 border border-divider flex items-center justify-between gap-3 text-xs">
            <div className="truncate">
              <span className="font-semibold text-foreground tabular-nums">
                {cartCount} {cartCount === 1 ? "cake" : "cakes"}:
              </span>{" "}
              <span className="text-secondary">
                {cart.map((c) => `${c.quantity}× ${c.name}`).join(", ")}
              </span>
            </div>
            <span className="font-bold text-primary-dark shrink-0 tabular-nums">₹{cartTotal}</span>
          </div>
        ) : (
          <div className="bg-white rounded-2xl px-4 py-3 border border-divider flex items-center justify-between text-xs">
            <span className="text-secondary">Your cake box is empty</span>
            <Link to="/" className="font-semibold text-primary hover:underline">
              Browse menu
            </Link>
          </div>
        )}

        <form onSubmit={handleConfirmOrder} className="space-y-4">
          <div className="bg-white rounded-2xl border border-divider overflow-hidden">
            <div className="bg-primary text-white text-xs font-medium px-4 py-2.5 flex items-center justify-between">
              <span>Counter pickup order</span>
              <span className="text-gold-light font-semibold">Pay at studio</span>
            </div>

            <div className="divide-y divide-divider-light">
              {/* Name */}
              <label
                htmlFor="checkout-name"
                className="flex items-center gap-3.5 px-4 h-16 cursor-text focus-within:bg-primary-soft/40 transition-colors"
              >
                <User className="w-4.5 h-4.5 text-secondary shrink-0" />
                <div className="relative flex-1 h-full">
                  <span
                    className={`pointer-events-none absolute left-0 transition-all duration-150 ${
                      nameActive
                        ? "top-2.5 text-xs font-medium text-secondary"
                        : "top-1/2 -translate-y-1/2 text-sm text-muted"
                    }`}
                  >
                    Your name
                  </span>
                  <input
                    id="checkout-name"
                    type="text"
                    autoComplete="name"
                    required
                    value={name}
                    onFocus={() => setFocusedField("name")}
                    onBlur={() => setFocusedField(null)}
                    onChange={(e) => handleNameChange(e.target.value)}
                    className="w-full h-full bg-transparent pt-6 pb-1.5 text-sm font-semibold text-foreground focus:outline-none"
                  />
                </div>
              </label>

              {/* Mobile */}
              <label
                htmlFor="checkout-phone"
                className="flex items-center gap-3.5 px-4 h-16 cursor-text focus-within:bg-primary-soft/40 transition-colors"
              >
                <Phone className="w-4.5 h-4.5 text-secondary shrink-0" />
                <div className="relative flex-1 h-full flex items-end pb-1.5">
                  <span
                    className={`pointer-events-none absolute left-0 transition-all duration-150 ${
                      phoneActive
                        ? "top-2.5 text-xs font-medium text-secondary"
                        : "top-1/2 -translate-y-1/2 text-sm text-muted"
                    }`}
                  >
                    Mobile number
                  </span>
                  <div className="flex items-center w-full pt-5">
                    {phoneActive && (
                      <span className="text-sm font-bold text-primary-dark mr-1.5 select-none shrink-0 tabular-nums">
                        +91
                      </span>
                    )}
                    <input
                      id="checkout-phone"
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel-national"
                      required
                      pattern="[6-9][0-9]{9}"
                      title="Enter a 10-digit Indian mobile number starting with 6, 7, 8, or 9."
                      value={phone}
                      onFocus={() => setFocusedField("phone")}
                      onBlur={() => setFocusedField(null)}
                      onChange={(e) => handlePhoneChange(e.target.value)}
                      className="w-full bg-transparent text-sm font-semibold text-foreground tracking-wide tabular-nums focus:outline-none"
                    />
                  </div>
                </div>
                {phone.length === 10 && isValidIndianMobile(phone) && (
                  <Check className="w-4 h-4 text-success stroke-[2.5] shrink-0" />
                )}
              </label>

              {/* Pickup Date & Time */}
              <div className="flex items-center justify-between gap-3 px-4 min-h-16 py-2.5">
                <button
                  type="button"
                  onClick={() => handleModeSelect("schedule")}
                  className="flex items-center gap-3.5 flex-1 min-w-0 text-left cursor-pointer"
                >
                  <Calendar className="w-4.5 h-4.5 text-secondary shrink-0" />
                  <div className="min-w-0 flex-1">
                    {pickupActive ? (
                      <>
                        <p className="text-xs font-medium text-secondary leading-tight">
                          Pickup slot
                        </p>
                        <p className="text-sm font-semibold text-foreground truncate mt-0.5">
                          {pickupDisplay}
                        </p>
                      </>
                    ) : (
                      <p className="text-sm text-muted truncate">
                        Choose pickup slot
                      </p>
                    )}
                  </div>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleModeSelect("now")}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                      pickupMode === "now"
                        ? "bg-primary text-white"
                        : "bg-surface-alt hover:bg-primary-light text-primary-dark"
                    }`}
                  >
                    Takeaway
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModeSelect("schedule")}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                      hasScheduledSlot
                        ? "bg-primary text-white"
                        : "bg-surface-alt hover:bg-primary-light text-primary-dark"
                    }`}
                  >
                    Schedule
                  </button>
                </div>
              </div>

              {pickupMode === "schedule" && cart.map(line => {
                const { live, baking } = inventory(line);
                const checked = Boolean(live + baking) && (choices[line.id] ?? !notes.trim());
                const fresh = checked ? Math.max(0, line.quantity - live - baking) : line.quantity;
                return <label key={line.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                  <input type="checkbox" disabled={!live && !baking} checked={checked}
                    onChange={() => setChoices(prev => ({ ...prev, [line.id]: !checked }))} />
                  <span>Use existing {line.name} {line.variant}
                    <small className="block">{live} live · {baking} baking{fresh > 0 && (" · Bake " + fresh + " new")}</small>
                  </span>
                </label>;
              })}
              {/* Writing on cake */}
              <label
                htmlFor="checkout-notes"
                className="flex items-center gap-3.5 px-4 h-16 cursor-text focus-within:bg-primary-soft/40 transition-colors"
              >
                <PenLine className="w-4.5 h-4.5 text-secondary shrink-0" />
                <div className="relative flex-1 h-full">
                  <span
                    className={`pointer-events-none absolute left-0 transition-all duration-150 ${
                      notesActive
                        ? "top-2.5 text-xs font-medium text-secondary"
                        : "top-1/2 -translate-y-1/2 text-sm text-muted"
                    }`}
                  >
                    Message on cake (optional)
                  </span>
                  <input
                    id="checkout-notes"
                    type="text"
                    value={notes}
                    onFocus={() => setFocusedField("notes")}
                    onBlur={() => setFocusedField(null)}
                    onChange={(e) => handleNotesChange(e.target.value)}
                    className="w-full h-full bg-transparent pt-6 pb-1.5 text-sm font-semibold text-foreground focus:outline-none"
                  />
                </div>
              </label>
            </div>
          </div>

          {validationError && (
            <div role="alert" className="bg-danger-light border border-danger/25 rounded-2xl px-4 py-3 flex items-start gap-2.5 text-danger text-xs font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{validationError}</span>
            </div>
          )}

          {errorMessage && (
            <div role="alert" className="bg-danger-light border border-danger/25 rounded-2xl p-4 flex items-start gap-2.5 text-danger text-xs">
              <AlertTriangle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Couldn&apos;t place order</p>
                <p className="mt-0.5">{errorMessage}</p>
              </div>
            </div>
          )}

          {cart.length === 0 ? (
            <Link
              to="/"
              className="w-full py-3.5 bg-primary hover:bg-primary-hover text-white font-semibold rounded-full text-sm transition-all flex items-center justify-center"
            >
              Browse menu to order
            </Link>
          ) : (
            <button
              type="submit"
              disabled={isPlacing}
              className="w-full py-3.5 bg-primary hover:bg-primary-hover disabled:opacity-50 text-white font-semibold rounded-full text-sm shadow-[0_6px_18px_rgba(54,13,122,0.24)] transition-all active:scale-[0.99] flex items-center justify-center gap-2 cursor-pointer tabular-nums"
            >
              <span>{isPlacing ? "Placing pickup order..." : `Place pickup order — ₹${cartTotal}`}</span>
            </button>
          )}
        </form>
      </main>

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
