// webMenu/src/components/BookingDateTimeModal.jsx
import React, { useEffect, useMemo, useState } from "react";
import { X, Calendar, Clock, ChevronLeft, Check } from "lucide-react";
import { ScrollTimePicker } from "./ScrollTimePicker";

const WEEKDAYS_MON_FIRST = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function formatISO(year, monthIndex, day) {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function buildMonths(monthCount = 6) {
  const now = new Date();
  const baseYear = now.getFullYear();
  const baseMonth = now.getMonth();
  const todayStr = formatISO(baseYear, baseMonth, now.getDate());

  const months = [];
  for (let offset = 0; offset < monthCount; offset++) {
    const d = new Date(baseYear, baseMonth + offset, 1);
    const year = d.getFullYear();
    const month = d.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const leadingBlanks = (d.getDay() + 6) % 7;

    const cells = [];
    for (let i = 0; i < leadingBlanks; i++) {
      cells.push({ key: `blank-${year}-${month}-${i}`, blank: true });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = formatISO(year, month, day);
      const colIndex = (leadingBlanks + day - 1) % 7;
      cells.push({
        key: iso,
        blank: false,
        day,
        iso,
        isPast: iso < todayStr,
        isToday: iso === todayStr,
        isWeekend: colIndex === 5 || colIndex === 6,
      });
    }

    months.push({
      key: `${year}-${month}`,
      label: `${MONTH_NAMES[month]} ${year}`,
      cells,
    });
  }

  return months;
}

function formatDisplayDate(dateStr) {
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
}

export const BookingDateTimeModal = ({
  isOpen,
  initialDate = "",
  initialTime = "",
  initialStep = "date",
  onClose,
  onConfirm,
}) => {
  const months = useMemo(() => buildMonths(6), []);
  const [modalStep, setModalStep] = useState(
    initialStep === "time" && initialDate ? "time" : "date"
  );
  const [draftDate, setDraftDate] = useState(initialDate || "");
  const [draftTime, setDraftTime] = useState(initialTime || "04:00 PM");

  useEffect(() => {
    if (!isOpen) return undefined;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = "unset";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handlePickDate = (iso) => {
    setDraftDate(iso);
    setModalStep("time");
  };

  const handleConfirm = () => {
    if (!draftDate || !draftTime) return;
    onConfirm(draftDate, draftTime);
  };

  const [clockMain, clockPeriod] = draftTime.split(" ");

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-foreground/55 backdrop-blur-xs animate-in fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="booking-datetime-modal-title"
    >
      <div
        className="relative bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-divider shadow-[0_20px_48px_rgba(23,11,40,0.24)] overflow-hidden flex flex-col max-h-[86vh] animate-in slide-in-from-bottom-6 sm:zoom-in-95"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 flex items-center justify-between gap-3 border-b border-divider shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {modalStep === "time" && (
              <button
                type="button"
                onClick={() => setModalStep("date")}
                aria-label="Back to date selection"
                className="w-8 h-8 rounded-full bg-surface-alt hover:bg-primary-light text-secondary hover:text-primary-dark flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            )}
            <h2
              id="booking-datetime-modal-title"
              className="font-display text-lg font-semibold text-foreground"
            >
              {modalStep === "date" ? "Choose pickup date" : "Choose pickup time"}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-full bg-surface-alt hover:bg-primary-light text-secondary hover:text-foreground flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {modalStep === "date" ? (
          <>
            <div className="grid grid-cols-7 px-4 py-2.5 border-b border-divider-light text-center bg-surface-alt/40 shrink-0">
              {WEEKDAYS_MON_FIRST.map((day) => (
                <span key={day} className="text-xs font-semibold text-secondary">
                  {day}
                </span>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-6">
              {months.map((month) => (
                <section key={month.key}>
                  <h3 className="font-display text-sm font-semibold text-foreground mb-3 px-1">
                    {month.label}
                  </h3>
                  <div className="grid grid-cols-7 gap-y-2 text-center tabular-nums">
                    {month.cells.map((cell) => {
                      if (cell.blank) {
                        return <div key={cell.key} className="h-10" />;
                      }

                      if (cell.isPast) {
                        return (
                          <div
                            key={cell.key}
                            className="h-10 flex items-center justify-center text-sm font-medium text-disabled line-through cursor-not-allowed select-none"
                          >
                            {cell.day}
                          </div>
                        );
                      }

                      const isSelected = cell.iso === draftDate;

                      return (
                        <div key={cell.key} className="flex items-center justify-center h-10">
                          <button
                            type="button"
                            onClick={() => handlePickDate(cell.iso)}
                            className={`w-10 h-10 rounded-full text-sm flex items-center justify-center transition-all cursor-pointer ${
                              isSelected
                                ? "bg-primary text-white font-bold shadow-xs"
                                : cell.isToday
                                ? "border-2 border-primary text-primary-dark font-bold hover:bg-primary-light"
                                : cell.isWeekend
                                ? "text-danger font-medium hover:bg-danger-light/60"
                                : "text-foreground font-medium hover:bg-primary-soft"
                            }`}
                          >
                            {cell.day}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="p-5 space-y-4 overflow-y-auto">
              <div className="flex items-center justify-between bg-surface-alt border border-divider rounded-2xl px-4 py-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  <Calendar className="w-4 h-4 text-primary" />
                  <span>{formatDisplayDate(draftDate)}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setModalStep("date")}
                  className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                >
                  Change date
                </button>
              </div>

              <div className="text-center py-1">
                <div className="inline-flex items-baseline gap-2 tabular-nums">
                  <Clock className="w-4 h-4 text-primary self-center" />
                  <span className="font-display text-3xl font-semibold tracking-tight text-primary-deep">
                    {clockMain}
                  </span>
                  <span className="text-xs font-bold text-primary bg-primary-light px-2.5 py-1 rounded-full">
                    {clockPeriod}
                  </span>
                </div>
                <p className="text-xs text-secondary mt-1">
                  Scroll or tap to set your pickup time
                </p>
              </div>

              <ScrollTimePicker value={draftTime} onChange={setDraftTime} />
            </div>

            <div className="px-5 py-4 border-t border-divider bg-white flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setModalStep("date")}
                className="px-4 py-3 rounded-full bg-surface-alt hover:bg-primary-light border border-divider text-secondary text-xs font-semibold transition-colors cursor-pointer"
              >
                Back
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                className="flex-1 py-3 rounded-full bg-primary hover:bg-primary-hover text-white text-xs font-semibold shadow-[0_4px_14px_rgba(54,13,122,0.24)] transition-all active:scale-[0.99] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Confirm pickup slot</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
