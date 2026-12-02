// webMenu/src/components/PremiumDatePicker.jsx
import React, { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

const parseDateStr = (str) => {
  if (!str) {
    const now = new Date();
    return { y: now.getFullYear(), m: now.getMonth(), d: now.getDate() };
  }
  const [y, m, d] = str.split("-").map(Number);
  return { y, m: m - 1, d };
};

export const PremiumDatePicker = ({ value, onChange, minDate }) => {
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const effectiveMin = minDate || todayStr;

  const currentSelection = parseDateStr(value || todayStr);

  const [prevValue, setPrevValue] = useState(value);
  const [viewYear, setViewYear] = useState(currentSelection.y);
  const [viewMonth, setViewMonth] = useState(currentSelection.m);

  // Keep calendar month/year synced when value prop changes externally
  if (value && value !== prevValue) {
    setPrevValue(value);
    const parsed = parseDateStr(value);
    setViewYear(parsed.y);
    setViewMonth(parsed.m);
  }

  const minParsed = parseDateStr(effectiveMin);
  const isAtMinMonth = viewYear === minParsed.y && viewMonth === minParsed.m;
  const isAtMaxMonth = viewYear > minParsed.y + 1;

  const handlePrevMonth = () => {
    if (isAtMinMonth) return;
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (isAtMaxMonth) return;
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstDayWeekday = new Date(viewYear, viewMonth, 1).getDay();

  const days = [];
  for (let i = 0; i < firstDayWeekday; i++) {
    days.push({ key: `blank-${i}`, blank: true });
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const dStr = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const isPast = dStr < effectiveMin;
    const isSelected = dStr === value;
    const isToday = dStr === todayStr;

    days.push({
      key: dStr,
      dayNumber: d,
      dateStr: dStr,
      isPast,
      isSelected,
      isToday,
      blank: false,
    });
  }

  return (
    <div className="select-none bg-primary-soft rounded-2xl border border-primary-border p-3.5">
      {/* Month & Navigation */}
      <div className="flex items-center justify-between mb-3 px-1">
        <span className="font-extrabold text-sm text-foreground">
          {MONTH_NAMES[viewMonth]} {viewYear}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handlePrevMonth}
            disabled={isAtMinMonth}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-secondary hover:text-primary-dark hover:bg-primary-light disabled:opacity-25 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors cursor-pointer"
            title="Previous month"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleNextMonth}
            disabled={isAtMaxMonth}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-secondary hover:text-primary-dark hover:bg-primary-light disabled:opacity-25 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors cursor-pointer"
            title="Next month"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Weekdays */}
      <div className="grid grid-cols-7 gap-1 text-center mb-1.5">
        {WEEKDAYS.map((w) => (
          <span key={w} className="text-[10px] font-bold text-muted uppercase tracking-wider">
            {w}
          </span>
        ))}
      </div>

      {/* Days Grid */}
      <div className="grid grid-cols-7 gap-1 text-center">
        {days.map((item) => {
          if (item.blank) {
            return <div key={item.key} className="h-8 sm:h-9 w-full" />;
          }

          if (item.isPast) {
            return (
              <div
                key={item.key}
                className="h-8 sm:h-9 w-full flex items-center justify-center text-xs font-medium text-disabled cursor-not-allowed"
              >
                {item.dayNumber}
              </div>
            );
          }

          if (item.isSelected) {
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onChange(item.dateStr)}
                className="h-8 sm:h-9 w-full flex flex-col items-center justify-center text-xs font-black bg-primary text-white rounded-xl shadow-xs scale-105 transition-all cursor-pointer"
              >
                <span>{item.dayNumber}</span>
                {item.isToday && <span className="w-1 h-1 rounded-full bg-white mt-0.5" />}
              </button>
            );
          }

          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onChange(item.dateStr)}
              className={`h-8 sm:h-9 w-full flex flex-col items-center justify-center text-xs transition-all rounded-xl cursor-pointer ${
                item.isToday
                  ? "text-primary-dark font-bold border border-primary-border-strong bg-white hover:bg-primary-light/60"
                  : "text-secondary font-medium hover:bg-primary-light/60 hover:text-primary-dark"
              }`}
            >
              <span>{item.dayNumber}</span>
              {item.isToday && <span className="w-1 h-1 rounded-full bg-primary mt-0.5" />}
            </button>
          );
        })}
      </div>
    </div>
  );
};
