// webMenu/src/pages/CheckoutPage.jsx
import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Calendar, Clock } from "lucide-react";
import { useCart } from "../context/CartContext";
import { createOrder, fetchCompany } from "../api";
import { ScrollTimePicker } from "../components/ScrollTimePicker";
import { PremiumDatePicker } from "../components/PremiumDatePicker";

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

const getTodayDateString = () => {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const formatDisplayDate = (dateStr) => {
  if (!dateStr) return "";
  try {
    const [year, month, day] = dateStr.split("-").map(Number);
    const d = new Date(year, month - 1, day);
    const weekday = d.toLocaleDateString("en-IN", { weekday: "short" });
    const monthName = d.toLocaleDateString("en-IN", { month: "short" });
    return `${weekday}, ${day} ${monthName} ${year}`;
  } catch {
    return dateStr;
  }
};

export const CheckoutPage = () => {
  const { cart, cartTotal, cartCount, clearCart, company, customerDetails, setCustomerDetails } =
    useCart();
  const navigate = useNavigate();

  const todayStr = getTodayDateString();

  const [name, setName] = useState(customerDetails.name || "");
  const [phone, setPhone] = useState(() => extract10Digits(customerDetails.phone || ""));
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [wheelTime, setWheelTime] = useState("04:00 PM");
  const [notes, setNotes] = useState(customerDetails.notes || "");
  const [isPlacing, setIsPlacing] = useState(false);

  const handleNameChange = (val) => {
    setName(val);
    setCustomerDetails((prev) => ({ ...prev, name: val }));
  };

  const handlePhoneChange = (raw) => {
    const cleaned = extract10Digits(raw);
    setPhone(cleaned);
    setCustomerDetails((prev) => ({
      ...prev,
      phone: cleaned ? `+91 ${cleaned}` : "",
    }));
  };

  const handleNotesChange = (val) => {
    setNotes(val);
    setCustomerDetails((prev) => ({ ...prev, notes: val }));
  };

  const handleConfirmOrder = async (e) => {
    e.preventDefault();
    if (cart.length === 0) {
      alert("Your cart is empty. Please add cakes to place an order.");
      return;
    }
    if (!name.trim()) {
      alert("Please enter your name.");
      return;
    }
    if (!phone.trim()) {
      alert("Please enter your mobile phone number.");
      return;
    }
    if (!isValidIndianMobile(phone)) {
      alert("Please enter a valid 10-digit Indian mobile number.");
      return;
    }

    setIsPlacing(true);
    try {
      let activeComp = company;
      if (!activeComp || !activeComp._id) {
        activeComp = await fetchCompany();
      }
      if (!activeComp || !activeComp._id) {
        throw new Error("Unable to identify cake studio. Please refresh the page.");
      }
      const companyId = activeComp._id;
      const resolvedDate = formatDisplayDate(selectedDate);
      const resolvedTime = wheelTime;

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

      const createdOrder = await createOrder(companyId, payload);
      if (createdOrder) {
        clearCart();
        navigate(`/order/${createdOrder._id}`, { replace: true });
      }
    } catch (err) {
      alert("Error placing order: " + (err.message || "Please try again"));
      setIsPlacing(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#faf8f5] text-gray-900 pb-16">
      {/* Header */}
      <header className="bg-white/80 backdrop-blur-md border-b border-amber-100/80 sticky top-0 z-30">
        <div className="max-w-md mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link
              to="/cart"
              className="w-9 h-9 rounded-full bg-amber-50/80 hover:bg-amber-100 flex items-center justify-center transition-colors text-amber-900"
              title="Return to Cart"
            >
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <h1 className="font-extrabold text-base text-gray-900">Checkout</h1>
          </div>
          <span className="text-xs font-black bg-amber-100 text-amber-950 px-3 py-1 rounded-full">
            ₹{cartTotal}
          </span>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-md mx-auto px-4 pt-4">
        <form onSubmit={handleConfirmOrder} className="space-y-4">
          {/* Order Summary Line */}
          {cart.length > 0 ? (
            <div className="bg-white rounded-2xl p-3.5 border border-amber-100/80 shadow-xs flex items-center justify-between text-xs">
              <div className="truncate mr-3">
                <span className="font-extrabold text-gray-900">
                  {cartCount} {cartCount === 1 ? "item" : "items"}:
                </span>{" "}
                <span className="text-gray-500 font-medium">
                  {cart.map((c) => `${c.quantity}x ${c.name}`).join(", ")}
                </span>
              </div>
              <span className="font-black text-amber-800 shrink-0">₹{cartTotal}</span>
            </div>
          ) : (
            <div className="bg-white rounded-2xl p-3.5 border border-amber-100/80 shadow-xs flex items-center justify-between text-xs">
              <span className="text-gray-500 font-medium">Your cart is empty</span>
              <Link to="/" className="font-bold text-amber-800 hover:text-amber-900 underline">
                Browse Menu
              </Link>
            </div>
          )}

          {/* Contact Details Card */}
          <div className="bg-white rounded-2xl p-4 sm:p-5 border border-amber-100/80 shadow-xs space-y-3.5">
            <div>
              <label className="text-xs font-bold text-gray-700 block mb-1">
                Name
              </label>
              <input
                type="text"
                required
                placeholder="Your name"
                className="w-full text-sm bg-gray-50/80 border border-gray-200 rounded-xl px-3.5 py-2.5 text-gray-900 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:bg-white transition-all font-medium"
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
              />
            </div>

            <div>
              <label className="text-xs font-bold text-gray-700 block mb-1">
                Phone Number
              </label>
              <div className="flex items-center rounded-xl border border-gray-200 bg-gray-50/80 overflow-hidden focus-within:ring-2 focus-within:ring-amber-500 focus-within:bg-white focus-within:border-amber-500 transition-all">
                <span className="px-3 py-2.5 bg-amber-50/80 border-r border-gray-200 text-xs font-black text-amber-900 select-none shrink-0">
                  +91
                </span>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  required
                  placeholder="Mobile number"
                  className="w-full text-sm bg-transparent px-3 py-2.5 text-gray-900 focus:outline-none font-semibold tracking-wide"
                  value={phone}
                  onChange={(e) => handlePhoneChange(e.target.value)}
                />
                {phone.length === 10 && isValidIndianMobile(phone) && (
                  <span className="pr-3 text-emerald-600 text-xs font-black shrink-0">✓</span>
                )}
              </div>
            </div>
          </div>

          {/* Pickup Date & Time Card */}
          <div className="bg-white rounded-2xl p-4 sm:p-5 border border-amber-100/80 shadow-xs space-y-4">
            {/* Date Section */}
            <div>
              <div className="flex items-center justify-between mb-2.5">
                <label className="text-xs font-bold text-gray-700 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-amber-600" />
                  <span>Pickup Date</span>
                </label>
                <span className="text-[11px] font-black text-amber-900 bg-amber-50 border border-amber-200/70 px-2.5 py-0.5 rounded-full">
                  {formatDisplayDate(selectedDate)}
                </span>
              </div>
              <PremiumDatePicker
                value={selectedDate}
                onChange={setSelectedDate}
                minDate={todayStr}
              />
            </div>

            <div className="border-t border-gray-100" />

            {/* Time Section */}
            <div>
              <div className="flex items-center justify-between mb-2.5">
                <label className="text-xs font-bold text-gray-700 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-amber-600" />
                  <span>Pickup Time</span>
                </label>
                <span className="text-[11px] font-black text-amber-900 bg-amber-50 border border-amber-200/70 px-2.5 py-0.5 rounded-full">
                  {wheelTime}
                </span>
              </div>
              <ScrollTimePicker
                value={wheelTime}
                onChange={setWheelTime}
              />
            </div>
          </div>

          {/* Writing on Cake */}
          <div className="bg-white rounded-2xl p-4 sm:p-5 border border-amber-100/80 shadow-xs">
            <label className="text-xs font-bold text-gray-700 block mb-1">
              Writing on Cake (Optional)
            </label>
            <textarea
              rows={2}
              placeholder="e.g. Happy Birthday Sneha..."
              className="w-full text-xs bg-gray-50/80 border border-gray-200 rounded-xl px-3.5 py-2.5 text-gray-900 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:bg-white transition-all font-medium"
              value={notes}
              onChange={(e) => handleNotesChange(e.target.value)}
            />
          </div>

          {/* Place Order CTA */}
          <div className="pt-1">
            {cart.length === 0 ? (
              <Link
                to="/"
                className="w-full py-3.5 bg-amber-600 hover:bg-amber-700 text-white font-extrabold rounded-2xl text-sm shadow-md shadow-amber-600/25 transition-all flex items-center justify-center text-center cursor-pointer"
              >
                Browse Menu to Order
              </Link>
            ) : (
              <button
                type="submit"
                disabled={isPlacing}
                className="w-full py-3.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-extrabold rounded-2xl text-sm shadow-md shadow-amber-600/25 transition-all active:scale-[0.99] flex items-center justify-center gap-2 cursor-pointer"
              >
                {isPlacing ? (
                  <span>Placing Order...</span>
                ) : (
                  <span>Place Order • ₹{cartTotal}</span>
                )}
              </button>
            )}
          </div>
        </form>
      </main>
    </div>
  );
};
