// webMenu/src/components/ScrollTimePicker.jsx
import React, { useRef, useEffect } from "react";
import { ChevronUp, ChevronDown } from "lucide-react";

const HOURS = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"];
const MINUTES = ["00", "05", "10", "15", "20", "25", "30", "35", "40", "45", "50", "55"];
const PERIODS = ["AM", "PM"];

const ITEM_HEIGHT = 44;
const VIEW_HEIGHT = ITEM_HEIGHT * 3;
const PADDING = ITEM_HEIGHT;

const GRID_COLS =
  "grid grid-cols-[3.75rem_0.875rem_3.75rem_3.75rem] sm:grid-cols-[4.25rem_1rem_4.25rem_4.25rem] justify-center gap-x-2 sm:gap-x-3";

const WheelTrack = ({ items, value, onChange, trackRef }) => {
  const isScrollingRef = useRef(false);
  const scrollDebounceRef = useRef(null);

  const selectedIndex = items.indexOf(value) !== -1 ? items.indexOf(value) : 0;

  useEffect(() => {
    if (!isScrollingRef.current && trackRef.current) {
      trackRef.current.scrollTop = selectedIndex * ITEM_HEIGHT;
    }
  }, [selectedIndex, trackRef]);

  useEffect(() => {
    return () => {
      if (scrollDebounceRef.current) clearTimeout(scrollDebounceRef.current);
    };
  }, []);

  const handleScroll = (e) => {
    isScrollingRef.current = true;
    if (scrollDebounceRef.current) clearTimeout(scrollDebounceRef.current);

    const scrollTop = e.target.scrollTop;

    scrollDebounceRef.current = setTimeout(() => {
      isScrollingRef.current = false;
      const index = Math.max(0, Math.min(items.length - 1, Math.round(scrollTop / ITEM_HEIGHT)));
      if (items[index] && items[index] !== value) {
        onChange(items[index]);
      }
      if (trackRef.current) {
        trackRef.current.scrollTo({
          top: index * ITEM_HEIGHT,
          behavior: "smooth",
        });
      }
    }, 80);
  };

  const handleItemClick = (idx, itemVal) => {
    onChange(itemVal);
    if (trackRef.current) {
      trackRef.current.scrollTo({
        top: idx * ITEM_HEIGHT,
        behavior: "smooth",
      });
    }
  };

  return (
    <div
      ref={trackRef}
      onScroll={handleScroll}
      style={{
        height: `${VIEW_HEIGHT}px`,
        paddingTop: `${PADDING}px`,
        paddingBottom: `${PADDING}px`,
        scrollbarWidth: "none",
        msOverflowStyle: "none",
      }}
      className="w-full overflow-y-auto overscroll-contain snap-y snap-mandatory select-none relative [&::-webkit-scrollbar]:hidden"
    >
      {items.map((item, idx) => {
        const isSelected = item === value;
        return (
          <div
            key={item}
            onClick={() => handleItemClick(idx, item)}
            style={{ height: `${ITEM_HEIGHT}px` }}
            className={`flex items-center justify-center snap-center cursor-pointer tabular-nums leading-none transition-all ${
              isSelected
                ? "text-primary-deep font-bold text-xl"
                : "text-muted font-medium text-sm hover:text-secondary"
            }`}
          >
            {item}
          </div>
        );
      })}
    </div>
  );
};

export const ScrollTimePicker = ({ value, onChange }) => {
  const hourRef = useRef(null);
  const minuteRef = useRef(null);
  const periodRef = useRef(null);

  const parseTime = (str) => {
    if (!str || str.includes("ASAP")) {
      return { hour: "04", minute: "00", period: "PM" };
    }
    const match = str.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
    if (match) {
      const h = match[1].padStart(2, "0");
      const m = match[2];
      const p = match[3].toUpperCase();
      const validH = HOURS.includes(h) ? h : "04";
      const validM = MINUTES.includes(m) ? m : "00";
      const validP = PERIODS.includes(p) ? p : "PM";
      return { hour: validH, minute: validM, period: validP };
    }
    return { hour: "04", minute: "00", period: "PM" };
  };

  const { hour, minute, period } = parseTime(value);

  const update = (newH, newM, newP) => {
    onChange(`${newH}:${newM} ${newP}`);
  };

  const stepColumn = (colKey, items, current, delta, apply) => {
    const refMap = { hour: hourRef, minute: minuteRef, period: periodRef };
    const trackRef = refMap[colKey];
    const curIdx = Math.max(0, items.indexOf(current));
    const nextIdx = Math.max(0, Math.min(items.length - 1, curIdx + delta));
    apply(items[nextIdx]);
    if (trackRef?.current) {
      trackRef.current.scrollTo({
        top: nextIdx * ITEM_HEIGHT,
        behavior: "smooth",
      });
    }
  };

  const columns = [
    {
      key: "hour",
      label: "Hour",
      items: HOURS,
      value: hour,
      onChange: (h) => update(h, minute, period),
    },
    {
      key: "minute",
      label: "Minute",
      items: MINUTES,
      value: minute,
      onChange: (m) => update(hour, m, period),
    },
    {
      key: "period",
      label: "AM/PM",
      items: PERIODS,
      value: period,
      onChange: (p) => update(hour, minute, p),
    },
  ];

  return (
    <div className="bg-surface-alt/70 rounded-2xl border border-divider px-3 py-3.5 sm:px-4 select-none">
      {/* Labels row */}
      <div className={`${GRID_COLS} items-center mb-1`}>
        <span className="text-xs font-medium text-secondary text-center">Hour</span>
        <span aria-hidden="true" />
        <span className="text-xs font-medium text-secondary text-center">Minute</span>
        <span className="text-xs font-medium text-secondary text-center">AM/PM</span>
      </div>

      {/* Step Up row */}
      <div className={`${GRID_COLS} items-center mb-0.5`}>
        {columns.map((col, idx) => {
          const isFirst = col.items.indexOf(col.value) <= 0;
          return (
            <React.Fragment key={col.key}>
              {idx === 1 && <span aria-hidden="true" />}
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => stepColumn(col.key, col.items, col.value, -1, col.onChange)}
                  disabled={isFirst}
                  className="w-8 h-6 flex items-center justify-center text-muted hover:text-primary-dark disabled:opacity-25 transition-colors cursor-pointer"
                  aria-label={`Previous ${col.label}`}
                >
                  <ChevronUp className="w-4 h-4" />
                </button>
              </div>
            </React.Fragment>
          );
        })}
      </div>

      {/* Wheel band (highlight pill + fades locked to the exact 3-row viewport) */}
      <div className="relative" style={{ height: `${VIEW_HEIGHT}px` }}>
        <div
          style={{ top: `${ITEM_HEIGHT}px`, height: `${ITEM_HEIGHT}px` }}
          className="absolute inset-x-1 sm:inset-x-2 bg-primary-light/90 border border-primary-border-strong/75 rounded-xl pointer-events-none z-0"
        />

        <div
          style={{ height: `${PADDING}px` }}
          className="absolute inset-x-0 top-0 bg-gradient-to-b from-surface-alt/95 via-surface-alt/65 to-transparent pointer-events-none z-20"
        />

        <div
          style={{ height: `${PADDING}px` }}
          className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-surface-alt/95 via-surface-alt/65 to-transparent pointer-events-none z-20"
        />

        <div className={`relative z-10 ${GRID_COLS} items-center h-full`}>
          <WheelTrack
            items={HOURS}
            value={hour}
            onChange={(h) => update(h, minute, period)}
            trackRef={hourRef}
          />

          <div
            style={{ height: `${ITEM_HEIGHT}px` }}
            className="flex items-center justify-center"
            aria-hidden="true"
          >
            <span className="text-2xl font-bold text-primary leading-none -mt-0.5">
              :
            </span>
          </div>

          <WheelTrack
            items={MINUTES}
            value={minute}
            onChange={(m) => update(hour, m, period)}
            trackRef={minuteRef}
          />

          <WheelTrack
            items={PERIODS}
            value={period}
            onChange={(p) => update(hour, minute, p)}
            trackRef={periodRef}
          />
        </div>
      </div>

      {/* Step Down row */}
      <div className={`${GRID_COLS} items-center mt-0.5`}>
        {columns.map((col, idx) => {
          const isLast = col.items.indexOf(col.value) >= col.items.length - 1;
          return (
            <React.Fragment key={col.key}>
              {idx === 1 && <span aria-hidden="true" />}
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => stepColumn(col.key, col.items, col.value, 1, col.onChange)}
                  disabled={isLast}
                  className="w-8 h-6 flex items-center justify-center text-muted hover:text-primary-dark disabled:opacity-25 transition-colors cursor-pointer"
                  aria-label={`Next ${col.label}`}
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
              </div>
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};
