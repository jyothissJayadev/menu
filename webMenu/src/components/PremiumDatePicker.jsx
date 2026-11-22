// webMenu/src/components/PremiumDatePicker.jsx
import React, { useState, useEffect } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

export const PremiumDatePicker = ({ value, onChange, minDate }) => {
  const parseDateStr = (str) => {
    if (!str) {
      const now = new Date();
      return { y: now.getFullYear(), m: now.getMonth(), d: now.getDate() };
    }
    const [y, m, d] = str.split("-").map(Number);
    return { y, m: m - 1, d };
  };

  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const effectiveMin = minDate || todayStr;

  const currentSelection = parseDateStr(value || todayStr);

  const [viewYear, setViewYear] = useState(currentSelection.y);
  const [viewMonth, setViewMonth] = useState(currentSelection.m);

  // Sync view when value prop updates
  useEffect(() => {
    if (value) {
      const parsed = parseDateStr(value);
      setViewYear(parsed.y);
      setViewMonth(parsed.m);
    }
  }, [value]);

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
    <div className="select-none bg-amber-50/40 rounded-2xl border border-amber-200/70 p-3.5">
      {/* Month & Navigation */}
      <div className="flex items-center justify-between mb-3 px-1">
        <span className="font-extrabold text-sm text-gray-900">
          {MONTH_NAMES[viewMonth]} {viewYear}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handlePrevMonth}
            disabled={isAtMinMonth}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-600 hover:text-amber-900 hover:bg-amber-100 disabled:opacity-20 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors"
            title="Previous month"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleNextMonth}
            disabled={isAtMaxMonth}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-600 hover:text-amber-900 hover:bg-amber-100 disabled:opacity-20 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors"
            title="Next month"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Weekdays */}
      <div className="grid grid-cols-7 gap-1 text-center mb-1.5">
        {WEEKDAYS.map((w) => (
          <span key={w} className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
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
                className="h-8 sm:h-9 w-full flex items-center justify-center text-xs font-medium text-gray-300 cursor-not-allowed"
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
                className="h-8 sm:h-9 w-full flex flex-col items-center justify-center text-xs font-black bg-amber-600 text-white rounded-xl shadow-xs scale-105 transition-all"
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
                  ? "text-amber-800 font-bold border border-amber-300 bg-white hover:bg-amber-100/60"
                  : "text-gray-700 font-medium hover:bg-amber-100/60 hover:text-amber-950"
              }`}
            >
              <span>{item.dayNumber}</span>
              {item.isToday && <span className="w-1 h-1 rounded-full bg-amber-600 mt-0.5" />}
            </button>
          );
        })}
      </div>
    </div>
  );
};
