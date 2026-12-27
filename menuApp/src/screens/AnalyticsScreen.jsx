import { inShop, orderShopName, displayOrderNumber } from '../productionBoard';
// src/screens/AnalyticsScreen.jsx
import React, { useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { BlurTargetView } from 'expo-blur';
import { COLORS, FONTS, SHADOWS, TYPE } from '../theme/colors';
import { useApp } from '../context/AppContext';
import { useScreenBlurTarget } from '../context/BlurTargetContext';
import { ServerStatusBanner } from '../components/ServerStatusBanner';
import { StatusBadge } from '../components/StatusBadge';
import { LiquidFilterSheet } from '../components/LiquidFilterSheet';
import { OrderDetailModal } from '../components/OrderDetailModal';
import { PressableScale } from '../components/PressableScale';

import { COLLECTED_STATUSES, summarizeOrders, financePage, paymentSummary } from '../financeOrders';
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const IST_DATE_FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const IST_HOUR_FMT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  hour12: false,
});

function toISTDateISO(ts) {
  const dt = new Date(ts);
  if (Number.isNaN(dt.getTime())) return IST_DATE_FMT.format(new Date());
  return IST_DATE_FMT.format(dt);
}

function toISTHour(ts) {
  const dt = new Date(ts);
  if (Number.isNaN(dt.getTime())) return 12;
  const h = Number(IST_HOUR_FMT.format(dt));
  return Number.isFinite(h) ? h % 24 : 12;
}

function parseISODate(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  return { year: y, month: m, day: d };
}

function formatISO(y, m, d) {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function shiftISO(iso, deltaDays) {
  const { year, month, day } = parseISODate(iso);
  const dt = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function getWeekdayIndexMon0(iso) {
  const { year, month, day } = parseISODate(iso);
  const dayOfWeek = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return (dayOfWeek + 6) % 7; // Mon=0 .. Sun=6
}

function getWeekBounds(anchorISO) {
  const monOffset = -getWeekdayIndexMon0(anchorISO);
  const startISO = shiftISO(anchorISO, monOffset);
  const endISO = shiftISO(startISO, 6);
  const s = parseISODate(startISO);
  const e = parseISODate(endISO);
  const label =
    s.month === e.month
      ? `${s.day} – ${e.day} ${MONTH_SHORT[s.month - 1]} ${e.year}`
      : `${s.day} ${MONTH_SHORT[s.month - 1]} – ${e.day} ${MONTH_SHORT[e.month - 1]}`;
  return { startISO, endISO, label };
}

function getMonthBounds(year, monthIndex) {
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const startISO = formatISO(year, monthIndex + 1, 1);
  const endISO = formatISO(year, monthIndex + 1, daysInMonth);
  return {
    startISO,
    endISO,
    daysInMonth,
    label: `${MONTH_NAMES[monthIndex]} ${year}`,
  };
}

function formatDisplayDate(iso, todayISO) {
  const { year, month, day } = parseISODate(iso);
  if (iso === todayISO) return `Today · ${day} ${MONTH_SHORT[month - 1]}`;
  if (iso === shiftISO(todayISO, -1)) return `Yesterday · ${day} ${MONTH_SHORT[month - 1]}`;
  return `${day} ${MONTH_SHORT[month - 1]} ${year}`;
}

function formatRupeesParts(amount) {
  const num = Number(amount) || 0;
  const rounded = Math.round(num * 100) / 100;
  const whole = Math.trunc(rounded);
  const frac = Math.round((rounded - whole) * 100);
  return {
    whole: whole.toLocaleString('en-IN'),
    decimal: frac > 0 ? `.${String(frac).padStart(2, '0')}` : '',
  };
}

function formatRupees(amount) {
  const { whole, decimal } = formatRupeesParts(amount);
  return `₹${whole}${decimal}`;
}

/**
 * Smooth glowing white curve chart drawn in pure React Native Views
 * (works across Expo Go, native Android/iOS, and Web without native SVG deps).
 */
function FinanceCurveChart({ values, xLabels }) {
  const [width, setWidth] = useState(0);
  const height = 108;
  const topPad = 20;
  const bottomPad = 8;
  const plotHeight = height - topPad - bottomPad;

  const { samples, maxVal } = useMemo(() => {
    const src = values.length >= 2 ? values : [values[0] || 0, values[0] || 0];
    const peak = Math.max(...src, 0);
    const outCount = 48;
    const out = [];
    for (let i = 0; i < outCount; i += 1) {
      const t = (i / (outCount - 1)) * (src.length - 1);
      const lo = Math.floor(t);
      const hi = Math.min(src.length - 1, lo + 1);
      const frac = t - lo;
      const mu = (1 - Math.cos(frac * Math.PI)) / 2;
      out.push(src[lo] * (1 - mu) + src[hi] * mu);
    }
    return { samples: out, maxVal: peak };
  }, [values]);

  const points = useMemo(() => {
    if (!width) return [];
    const usableW = Math.max(1, width);
    return samples.map((val, idx) => {
      const x = (idx / (samples.length - 1)) * usableW;
      const ratio = maxVal > 0 ? val / maxVal : 0;
      const y = topPad + (1 - ratio) * plotHeight;
      return { x, y, val };
    });
  }, [samples, maxVal, width, plotHeight]);

  return (
    <View style={styles.chartOuter}>
      <View
        style={[styles.chartPlot, { height }]}
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          if (w > 0 && Math.abs(w - width) > 1) setWidth(w);
        }}
      >
        {width > 0 && (
          <>
            {/* Baseline hairline */}
            <View style={styles.chartBaseline} />

            {/* Smooth polyline segments */}
            {points.slice(0, -1).map((p1, idx) => {
              const p2 = points[idx + 1];
              const dx = p2.x - p1.x;
              const dy = p2.y - p1.y;
              const len = Math.hypot(dx, dy) + 1.2;
              const cx = (p1.x + p2.x) / 2;
              const cy = (p1.y + p2.y) / 2;
              const angle = Math.atan2(dy, dx);
              const thickness = 2.6;
              return (
                <View
                  key={`seg-${idx}`}
                  style={{
                    position: 'absolute',
                    left: cx - len / 2,
                    top: cy - thickness / 2,
                    width: len,
                    height: thickness,
                    borderRadius: thickness / 2,
                    backgroundColor:
                      maxVal > 0 ? 'rgba(255, 255, 255, 0.94)' : 'rgba(255, 255, 255, 0.45)',
                    transform: [{ rotate: `${angle}rad` }],
                  }}
                />
              );
            })}
          </>
        )}
      </View>

      <View style={styles.xAxisRow}>
        {xLabels.map((lbl, idx) => (
          <Text key={`${lbl}-${idx}`} style={styles.xAxisText}>
            {lbl}
          </Text>
        ))}
      </View>
    </View>
  );
}

export const AnalyticsScreen = ({ embedded = false, onBack = null }) => {
  const { orders: allOrders } = useApp();
  const [shopScope, setShopScope] = useState('all');
  const orders = useMemo(() => allOrders.filter(order => inShop(order, shopScope)), [allOrders, shopScope]);
  const insets = useSafeAreaInsets();
  const blurTargetRef = useScreenBlurTarget(!embedded);
  const TargetWrap = embedded ? View : BlurTargetView;
  const targetWrapProps = embedded ? {} : { ref: blurTargetRef };

  const [todayISO] = useState(() => toISTDateISO(Date.now()));
  const { year: todayYear, month: todayMonth } = useMemo(() => parseISODate(todayISO), [todayISO]);

  // Active period filter state: 'day' | 'week' | 'month'
  const [periodMode, setPeriodMode] = useState('day');
  const [selectedDateISO, setSelectedDateISO] = useState(todayISO);
  const [weekAnchorISO, setWeekAnchorISO] = useState(todayISO);
  const [monthCursor, setMonthCursor] = useState({ year: todayYear, monthIndex: todayMonth - 1 });
  const [orderListFilter, setOrderListFilter] = useState('collected'); // 'collected' | 'all'
  const [selectedOrder, setSelectedOrder] = useState(null);

  // Calendar / Period Picker modal state
  const [pickerOpen, setPickerOpen] = useState(false);
  const [draftMode, setDraftMode] = useState('day');
  const [draftDateISO, setDraftDateISO] = useState(todayISO);
  const [draftWeekISO, setDraftWeekISO] = useState(todayISO);
  const [draftMonth, setDraftMonth] = useState({ year: todayYear, monthIndex: todayMonth - 1 });
  const [calendarMonth, setCalendarMonth] = useState({ year: todayYear, monthIndex: todayMonth - 1 });

  const openPeriodPicker = () => {
    Haptics.selectionAsync().catch(() => {});
    setDraftMode(periodMode);
    setDraftDateISO(selectedDateISO);
    setDraftWeekISO(weekAnchorISO);
    setDraftMonth(monthCursor);
    const refISO =
      periodMode === 'day'
        ? selectedDateISO
        : periodMode === 'week'
        ? weekAnchorISO
        : formatISO(monthCursor.year, monthCursor.monthIndex + 1, 1);
    const parsed = parseISODate(refISO);
    setCalendarMonth({ year: parsed.year, monthIndex: parsed.month - 1 });
    setPickerOpen(true);
  };

  const applyPeriodPicker = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setPeriodMode(draftMode);
    setSelectedDateISO(draftDateISO);
    setWeekAnchorISO(draftWeekISO);
    setMonthCursor(draftMonth);
    setPickerOpen(false);
  };

  const activeRange = useMemo(() => {
    if (periodMode === 'day') {
      return {
        startISO: selectedDateISO,
        endISO: selectedDateISO,
        label: formatDisplayDate(selectedDateISO, todayISO),
        modeLabel: 'Day',
      };
    }
    if (periodMode === 'week') {
      const wb = getWeekBounds(weekAnchorISO);
      return {
        startISO: wb.startISO,
        endISO: wb.endISO,
        label: wb.label,
        modeLabel: 'Week',
      };
    }
    const mb = getMonthBounds(monthCursor.year, monthCursor.monthIndex);
    return {
      startISO: mb.startISO,
      endISO: mb.endISO,
      daysInMonth: mb.daysInMonth,
      label: mb.label,
      modeLabel: 'Month',
    };
  }, [periodMode, selectedDateISO, weekAnchorISO, monthCursor, todayISO]);

  const canStepNext = useMemo(() => {
    if (periodMode === 'day') return selectedDateISO < todayISO;
    if (periodMode === 'week') return activeRange.endISO < todayISO;
    return monthCursor.year < todayYear || monthCursor.monthIndex < todayMonth - 1;
  }, [periodMode, selectedDateISO, todayISO, activeRange.endISO, monthCursor, todayYear, todayMonth]);

  const handleStepPeriod = (delta) => {
    Haptics.selectionAsync().catch(() => {});
    if (periodMode === 'day') {
      const next = shiftISO(selectedDateISO, delta);
      if (next <= todayISO) setSelectedDateISO(next);
    } else if (periodMode === 'week') {
      const nextAnchor = shiftISO(weekAnchorISO, delta * 7);
      const nextBounds = getWeekBounds(nextAnchor);
      if (nextBounds.startISO <= todayISO) setWeekAnchorISO(nextAnchor);
    } else {
      setMonthCursor((prev) => {
        const dt = new Date(Date.UTC(prev.year, prev.monthIndex + delta, 1));
        const y = dt.getUTCFullYear();
        const m = dt.getUTCMonth();
        if (y > todayYear || (y === todayYear && m > todayMonth - 1)) return prev;
        return { year: y, monthIndex: m };
      });
    }
  };

  // Orders & Collections in the selected period
  const receipts = useMemo(() => paymentSummary(orders, activeRange, toISTDateISO), [orders, activeRange]);
  const periodSummary = useMemo(
    () => summarizeOrders(orders, activeRange, toISTDateISO),
    [orders, activeRange]
  );

  // Smooth chart buckets for Day / Week / Month
  const chartModel = useMemo(() => {
    if (periodMode === 'day') {
      const slots = [
        { label: '09', minH: 0, maxH: 11, amount: 0 },
        { label: '12', minH: 11, maxH: 14, amount: 0 },
        { label: '15', minH: 14, maxH: 17, amount: 0 },
        { label: '18', minH: 17, maxH: 20, amount: 0 },
        { label: '21', minH: 20, maxH: 24, amount: 0 },
      ];
      for (const ord of periodSummary.collected) {
        const h = toISTHour(ord._periodTs);
        const slot = slots.find((s) => h >= s.minH && h < s.maxH) || slots[slots.length - 1];
        slot.amount += Number(ord.total) || 0;
      }
      return {
        values: slots.map((s) => s.amount),
        xLabels: ['9 AM', '12 PM', '3 PM', '6 PM', '9 PM'],
      };
    }

    if (periodMode === 'week') {
      const dayTotals = WEEKDAYS_SHORT.map(() => 0);
      for (const ord of periodSummary.collected) {
        const idx = getWeekdayIndexMon0(ord._periodISO);
        dayTotals[idx] += Number(ord.total) || 0;
      }
      return {
        values: dayTotals,
        xLabels: WEEKDAYS_SHORT,
      };
    }

    // Month: bucket by day of month 1..daysInMonth
    const days = activeRange.daysInMonth || 30;
    const dailyTotals = Array.from({ length: days }, () => 0);
    for (const ord of periodSummary.collected) {
      const { day } = parseISODate(ord._periodISO);
      if (day >= 1 && day <= days) {
        dailyTotals[day - 1] += Number(ord.total) || 0;
      }
    }
    return {
      values: dailyTotals,
      xLabels: ['01', '05', '10', '15', '20', '25', String(days).padStart(2, '0')],
    };
  }, [periodMode, periodSummary.collected, activeRange.daysInMonth]);

  // Calendar grid cells for the picker modal
  const calendarWeeks = useMemo(() => {
    const firstISO = formatISO(calendarMonth.year, calendarMonth.monthIndex + 1, 1);
    const daysInMonth = new Date(
      Date.UTC(calendarMonth.year, calendarMonth.monthIndex + 1, 0)
    ).getUTCDate();
    const leadBlanks = getWeekdayIndexMon0(firstISO);
    const cells = [];
    for (let i = 0; i < leadBlanks; i += 1) cells.push(null);
    for (let d = 1; d <= daysInMonth; d += 1) {
      cells.push(formatISO(calendarMonth.year, calendarMonth.monthIndex + 1, d));
    }
    while (cells.length % 7 !== 0) cells.push(null);

    const rows = [];
    for (let i = 0; i < cells.length; i += 7) {
      const weekCells = cells.slice(i, i + 7);
      const firstValid = weekCells.find(Boolean);
      const bounds = firstValid ? getWeekBounds(firstValid) : null;
      rows.push({ cells: weekCells, bounds });
    }
    return rows;
  }, [calendarMonth]);

  const stepCalendarMonth = (delta) => {
    Haptics.selectionAsync().catch(() => {});
    setCalendarMonth((prev) => {
      const dt = new Date(Date.UTC(prev.year, prev.monthIndex + delta, 1));
      const y = dt.getUTCFullYear();
      const m = dt.getUTCMonth();
      if (y > todayYear || (y === todayYear && m > todayMonth - 1)) return prev;
      return { year: y, monthIndex: m };
    });
  };

  const canNextCalendarMonth =
    calendarMonth.year < todayYear || calendarMonth.monthIndex < todayMonth - 1;

  const amountParts = formatRupeesParts(periodSummary.collectedTotal);
  const displayedOrders = useMemo(
    () => (orderListFilter === 'collected' ? periodSummary.collected : periodSummary.inPeriod),
    [orderListFilter, periodSummary.collected, periodSummary.inPeriod]
  );

  const scope = [shopScope, periodMode, activeRange.startISO, activeRange.endISO, orderListFilter].join('/');
  const [cursor, setCursor] = useState({ scope, page: 1 });
  const [jumpOpen, setJumpOpen] = useState(false);
  const listRef = React.useRef(null);
  const bodyY = React.useRef(0);
  const headerY = React.useRef(0);
  const { page, pages, rows, first, last } = useMemo(
    () => financePage(displayedOrders, cursor.scope === scope ? cursor.page : 1),
    [displayedOrders, cursor, scope]
  );
  if (cursor.scope !== scope || cursor.page !== page) {
    setCursor({ scope, page });
  }

  const changePage = next => {
    setJumpOpen(false);
    setCursor({ scope, page: next });
    listRef.current?.scrollTo({ y: Math.max(0, bodyY.current + headerY.current - insets.top - 8), animated: false });
  };

  const pager = pages > 1 && (
    <View style={styles.pager}>
      <Text style={styles.pageRange}>
        {first}–{last} of {displayedOrders.length.toLocaleString('en-IN')} orders
      </Text>
      <View style={styles.pageButtons}>
        {[
          ['First', 1, 'play-skip-back'],
          ['Previous', page - 1, 'chevron-back'],
          ['Next', page + 1, 'chevron-forward'],
          ['Last', pages, 'play-skip-forward'],
        ].map(([label, target, icon], index) => {
          const disabled = target === page || target < 1 || target > pages;
          return (
            <React.Fragment key={label}>
              {index === 2 && (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`Page ${page} of ${pages}. Jump to page`}
                  style={styles.jumpButton}
                  onPress={() => setJumpOpen(true)}
                >
                  <Text style={styles.pageNumber}>Page {page} of {pages}</Text>
                  <Ionicons name="chevron-down" size={14} color={COLORS.primaryDark} />
                </TouchableOpacity>
              )}
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={label + ' page'}
                accessibilityState={{ disabled }}
                disabled={disabled}
                onPress={() => changePage(target)}
                style={[styles.pageButton, disabled && { opacity: 0.3 }]}
              >
                <Ionicons name={icon} size={17} color={COLORS.primaryDark} />
              </TouchableOpacity>
            </React.Fragment>
          );
        })}
      </View>
    </View>
  );

  const dateSections = useMemo(() => {
    if (periodMode === 'day') return [];
    const groups = new Map();
    for (const ord of rows) {
      const iso = ord._periodISO;
      if (!groups.has(iso)) {
        const weekday = WEEKDAYS_SHORT[getWeekdayIndexMon0(iso)];
        const { day, month } = parseISODate(iso);
        const title =
          iso === todayISO
            ? `Today · ${day} ${MONTH_SHORT[month - 1]}`
            : iso === shiftISO(todayISO, -1)
            ? `Yesterday · ${day} ${MONTH_SHORT[month - 1]}`
            : `${weekday} · ${day} ${MONTH_SHORT[month - 1]}`;
        groups.set(iso, { iso, title, orders: [], ...periodSummary.days.get(iso) });
      }
      groups.get(iso).orders.push(ord);
    }
    return [...groups.values()];
  }, [periodMode, rows, todayISO, periodSummary.days]);

  const draftWeekBounds = getWeekBounds(draftWeekISO);

  const renderOrderRow = (ord) => {
    const orderNum = displayOrderNumber(ord);
    const dt = new Date(ord._periodTs);
    const timeStr = Number.isNaN(dt.getTime())
      ? ''
      : dt.toLocaleString('en-IN', {
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        });
    const itemsSummary = (ord.items || []).map((it) => `${it.qty}× ${it.name}`).join(', ');
    const isCollected = COLLECTED_STATUSES.includes(ord.status);

    return (
      <PressableScale
        key={ord._id}
        style={styles.orderRowCard}
        onPress={() => setSelectedOrder(ord)}
        haptic={false}
        scaleTo={0.985}
        accessibilityLabel={`Order #${orderNum}, ₹${ord.total}`}
      >
        <View style={styles.orderRowTop}>
          <View style={styles.orderRowLeft}>
            <Text style={styles.orderNumberText}>#{orderNum}</Text>
            <View style={styles.orderShopPill}>
              <Text style={styles.orderShopPillText}>{orderShopName(ord)}</Text>
            </View>
            <Text style={styles.orderCustomerText} numberOfLines={1}>
              {ord.customerName || ord.name || 'Customer'}
            </Text>
          </View>
          <StatusBadge status={ord.status} size="small" />
        </View>

        <Text style={styles.orderItemsText} numberOfLines={1}>
          {itemsSummary || 'Cake order'}
        </Text>

        <View style={styles.orderRowBottom}>
          <Text style={styles.orderTimeText}>{timeStr}</Text>
          <View style={styles.orderAmountWrap}>
            <Text style={styles.orderAmountHint}>{isCollected ? 'Delivered' : 'Expected'}</Text>
            <Text
              style={[
                styles.orderAmountText,
                !isCollected && { color: COLORS.textSecondary },
              ]}
            >
              ₹{Number(ord.total || 0).toLocaleString('en-IN')}
            </Text>
          </View>
        </View>
      </PressableScale>
    );
  };

  return (
    <View style={[styles.screen, embedded && styles.screenEmbedded]}>
      <TargetWrap {...targetWrapProps} style={{ flex: 1 }}>
        <ScrollView
          ref={listRef}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 104 }}
        >
          {/* Purple Gradient-Layered Hero Header matching reference UI */}
          <View style={[styles.hero, { paddingTop: Math.max(insets.top, 14) + 4 }]}>
            <View pointerEvents="none" style={styles.heroGlowTopRight} />
            <View pointerEvents="none" style={styles.heroGlowBottomLeft} />

            <ServerStatusBanner />

            {/* Top Bar: Back + Finance + Calendar Icon */}
            <View style={styles.heroNavRow}>
              {onBack ? (
                <PressableScale
                  onPress={onBack}
                  haptic="selection"
                  style={styles.heroIconBtn}
                  accessibilityLabel="Back to Catalog"
                >
                  <Ionicons name="arrow-back" size={20} color={COLORS.textWhite} />
                </PressableScale>
              ) : (
                <View style={styles.heroIconSpacer} />
              )}

              <Text style={styles.heroTitle}>Finance</Text>

              <PressableScale
                onPress={openPeriodPicker}
                haptic="selection"
                style={styles.heroIconBtn}
                accessibilityLabel="Select day, week, or month view"
              >
                <Ionicons name="calendar-outline" size={20} color={COLORS.textWhite} />
              </PressableScale>
            </View>

            <View style={styles.heroShopTrack} accessibilityRole="radiogroup" accessibilityLabel="Filter by shop">
              {[
                { id: 'all', label: 'All' },
                { id: 'main', label: 'Main' },
                { id: 'new', label: 'New' },
              ].map((opt) => {
                const selected = shopScope === opt.id;
                return (
                  <PressableScale
                    key={opt.id}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    onPress={() => setShopScope(opt.id)}
                    haptic="selection"
                    containerStyle={{ flex: 1 }}
                    style={[styles.heroShopBtn, selected && styles.heroShopBtnActive]}
                  >
                    <Text style={[styles.heroShopText, selected && styles.heroShopTextActive]}>
                      {opt.label}
                    </Text>
                  </PressableScale>
                );
              })}
            </View>
            <View style={styles.heroAmountBlock}>
              <View style={styles.heroAmountRow}>
                <Text style={styles.heroCurrency}>₹</Text>
                <Text style={styles.heroAmountWhole}>{amountParts.whole}</Text>
                {amountParts.decimal ? (
                  <Text style={styles.heroAmountDec}>{amountParts.decimal}</Text>
                ) : null}
              </View>

              {/* Period Stepper & Mode Pill */}
              <View style={styles.heroPeriodRow}>
                <PressableScale
                  onPress={() => handleStepPeriod(-1)}
                  haptic="selection"
                  style={styles.heroStepBtn}
                  accessibilityLabel={`Previous ${activeRange.modeLabel.toLowerCase()}`}
                >
                  <Ionicons name="chevron-back" size={16} color="rgba(255,255,255,0.88)" />
                </PressableScale>

                <PressableScale
                  onPress={openPeriodPicker}
                  haptic="selection"
                  style={styles.heroPeriodPill}
                  accessibilityLabel="Change view period"
                >
                  <Text style={styles.heroPeriodLabel}>{activeRange.label}</Text>
                  <View style={styles.heroModeTag}>
                    <Text style={styles.heroModeTagText}>{activeRange.modeLabel}</Text>
                  </View>
                </PressableScale>

                <PressableScale
                  onPress={() => canStepNext && handleStepPeriod(1)}
                  disabled={!canStepNext}
                  haptic="selection"
                  style={[styles.heroStepBtn, !canStepNext && { opacity: 0.3 }]}
                  accessibilityLabel={`Next ${activeRange.modeLabel.toLowerCase()}`}
                >
                  <Ionicons name="chevron-forward" size={16} color="rgba(255,255,255,0.88)" />
                </PressableScale>
              </View>
            </View>

            {/* Smooth White Curve Chart */}
            <FinanceCurveChart values={chartModel.values} xLabels={chartModel.xLabels} />
          </View>

          {/* Lower Content: Quiet Summary Metrics + Orders */}
          <View style={styles.body} onLayout={e => { bodyY.current = e.nativeEvent.layout.y; }}>
            <View style={styles.summaryRow}>
              <View style={styles.summaryCard}>
                <Text style={styles.summaryLabel}>Orders</Text>
                <Text style={styles.summaryValue} numberOfLines={1} adjustsFontSizeToFit>
                  {periodSummary.inPeriod.length.toLocaleString('en-IN')}
                </Text>
                <Text style={styles.summaryMeta} numberOfLines={1}>
                  {periodSummary.pendingCount > 0
                    ? `${periodSummary.pendingCount} pending · ${formatRupees(periodSummary.pendingTotal)}`
                    : periodSummary.avgOrder > 0
                    ? `Avg ${formatRupees(periodSummary.avgOrder)}`
                    : `${periodSummary.collected.length} delivered`}
                </Text>
              </View>

              <View style={styles.summaryCard}>
                <Text style={styles.summaryLabel}>Net collections</Text>
                <Text style={styles.summaryValue} numberOfLines={1} adjustsFontSizeToFit>
                  {formatRupees(receipts.net)}
                </Text>
                <Text style={styles.summaryMeta} numberOfLines={1}>
                  {receipts.discounts > 0
                    ? `Gross ${formatRupees(receipts.gross)} · −${formatRupees(receipts.discounts)} off`
                    : `Gross ${formatRupees(receipts.gross)}`}
                </Text>
              </View>
            </View>

            <View style={styles.paymentsCard}>
              <View style={styles.paymentsRow}>
                {[
                  { key: 'cash', label: 'Cash', value: receipts.cash },
                  { key: 'upi', label: 'UPI', value: receipts.upi },
                  { key: 'card', label: 'Card', value: receipts.card },
                ].map((m, idx) => (
                  <React.Fragment key={m.key}>
                    {idx > 0 && <View style={styles.breakdownDivider} />}
                    <View style={styles.paymentsCol}>
                      <Text style={styles.breakdownLabel}>{m.label}</Text>
                      <Text style={styles.paymentsValue} numberOfLines={1} adjustsFontSizeToFit>
                        {formatRupees(m.value)}
                      </Text>
                    </View>
                  </React.Fragment>
                ))}
              </View>

              {(receipts.refunds > 0 || receipts.outstanding > 0 || receipts.refundDue > 0) && (
                <View style={styles.alertsStrip}>
                  {receipts.refunds > 0 && (
                    <Text style={[styles.alertsStripText, { color: COLORS.danger }]}>
                      Refunded {formatRupees(receipts.refunds)}
                    </Text>
                  )}
                  {receipts.outstanding > 0 && (
                    <Text style={[styles.alertsStripText, { color: COLORS.warning }]}>
                      {formatRupees(receipts.outstanding)} due
                    </Text>
                  )}
                  {receipts.refundDue > 0 && (
                    <Text style={[styles.alertsStripText, { color: COLORS.danger }]}>
                      {formatRupees(receipts.refundDue)} to refund
                    </Text>
                  )}
                </View>
              )}
            </View>

            {/* Orders List Header + Switcher */}
            <View style={styles.listHeaderRow} onLayout={e => { headerY.current = e.nativeEvent.layout.y; }}>
              <Text style={styles.listHeading}>Orders</Text>
              <View style={styles.toggleRow}>
                {[
                  { key: 'collected', label: `Delivered (${periodSummary.collected.length})` },
                  { key: 'all', label: `All (${periodSummary.inPeriod.length})` },
                ].map((opt) => {
                  const active = orderListFilter === opt.key;
                  return (
                    <TouchableOpacity
                      key={opt.key}
                      onPress={() => {
                        Haptics.selectionAsync().catch(() => {});
                        setOrderListFilter(opt.key);
                      }}
                      style={[styles.toggleChip, active && styles.toggleChipActive]}
                      activeOpacity={0.85}
                    >
                      <Text style={[styles.toggleChipText, active && styles.toggleChipTextActive]}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {pager}
            {displayedOrders.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="wallet-outline" size={34} color={COLORS.textLight} />
                <Text style={styles.emptyTitle}>No orders in this view</Text>
                <Text style={styles.emptySub}>
                  Tap the calendar icon at the top right to switch Day, Week, or Month.
                </Text>
              </View>
            ) : periodMode === 'day' ? (
              <View style={styles.ordersStack}>{rows.map(renderOrderRow)}</View>
            ) : (
              <View style={styles.sectionsStack}>
                {dateSections.map((section) => (
                  <View key={section.iso} style={styles.dateSectionGroup}>
                    <View style={styles.dateSeparatorHeader}>
                      <View style={styles.dateSeparatorLeft}>
                        <View style={styles.dateCalendarIcon}>
                          <Ionicons name="calendar" size={12} color={COLORS.primaryDark} />
                        </View>
                        <Text style={styles.dateSeparatorTitle} numberOfLines={1}>{section.title}</Text>
                      </View>
                      <Text style={styles.dateSeparatorMeta}>
                        {orderListFilter === 'all' ? section.count : section.collectedCount} total · {formatRupees(section.collectedTotal)}
                      </Text>
                    </View>
                    <View style={styles.ordersStack}>
                      {section.orders.map(renderOrderRow)}
                    </View>
                  </View>
                ))}
              </View>
            )}
            {pager}
          </View>
        </ScrollView>
      </TargetWrap>

      <LiquidFilterSheet
        visible={jumpOpen}
        onClose={() => setJumpOpen(false)}
        title="Jump to page"
        subtitle={activeRange.label}
      >
        <ScrollView>
          {jumpOpen && Array.from({ length: pages }, (_, index) => {
            const target = index + 1;
            const { first, last } = financePage(displayedOrders, target);
            return (
              <TouchableOpacity
                key={target}
                accessibilityRole="button"
                accessibilityState={{ selected: target === page }}
                style={[styles.jumpRow, target === page && styles.toggleChipActive]}
                onPress={() => changePage(target)}
              >
                <Text style={styles.pageNumber}>Page {target}</Text>
                <Text style={styles.pageRange}>Orders {first}–{last}</Text>
                <Ionicons name={target === page ? 'checkmark' : 'chevron-forward'} size={16} color={COLORS.primaryDark} />
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </LiquidFilterSheet>

      {/* Calendar / Day-Week-Month Period Picker Sheet */}
      <LiquidFilterSheet
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Select Period"
        subtitle="Switch between Day, Week, and Month views"
        maxHeightRatio={0.82}
        footer={
          <PressableScale
            onPress={applyPeriodPicker}
            haptic="light"
            style={styles.applyBtn}
            accessibilityLabel="Apply selected period"
          >
            <Text style={styles.applyBtnText}>Show {draftMode === 'day' ? 'Day' : draftMode === 'week' ? 'Week' : 'Month'}</Text>
          </PressableScale>
        }
      >
        {/* Mode Switcher: Day | Week | Month */}
        <View style={styles.modeSwitcher}>
          {[
            { key: 'day', label: 'Day', icon: 'today-outline' },
            { key: 'week', label: 'Week', icon: 'calendar-number-outline' },
            { key: 'month', label: 'Month', icon: 'calendar-outline' },
          ].map((m) => {
            const active = draftMode === m.key;
            return (
              <TouchableOpacity
                key={m.key}
                style={[styles.modeTab, active && styles.modeTabActive]}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setDraftMode(m.key);
                }}
                activeOpacity={0.85}
              >
                <Ionicons
                  name={m.icon}
                  size={15}
                  color={active ? COLORS.textWhite : COLORS.textSecondary}
                />
                <Text style={[styles.modeTabText, active && styles.modeTabTextActive]}>
                  {m.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {draftMode === 'month' ? (
          /* Month Set Grid */
          <View style={styles.pickerSection}>
            <View style={styles.calHeader}>
              <TouchableOpacity
                style={styles.calNavBtn}
                onPress={() =>
                  setCalendarMonth((prev) => ({ ...prev, year: prev.year - 1 }))
                }
              >
                <Ionicons name="chevron-back" size={17} color={COLORS.primaryDark} />
              </TouchableOpacity>
              <Text style={styles.calHeaderTitle}>{calendarMonth.year}</Text>
              <TouchableOpacity
                style={[
                  styles.calNavBtn,
                  calendarMonth.year >= todayYear && { opacity: 0.35 },
                ]}
                disabled={calendarMonth.year >= todayYear}
                onPress={() =>
                  setCalendarMonth((prev) => ({
                    ...prev,
                    year: Math.min(todayYear, prev.year + 1),
                  }))
                }
              >
                <Ionicons name="chevron-forward" size={17} color={COLORS.primaryDark} />
              </TouchableOpacity>
            </View>

            <View style={styles.monthGrid}>
              {MONTH_SHORT.map((name, idx) => {
                const disabled =
                  calendarMonth.year > todayYear ||
                  (calendarMonth.year === todayYear && idx > todayMonth - 1);
                const selected =
                  draftMonth.year === calendarMonth.year && draftMonth.monthIndex === idx;
                return (
                  <TouchableOpacity
                    key={name}
                    disabled={disabled}
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      setDraftMonth({ year: calendarMonth.year, monthIndex: idx });
                    }}
                    style={[
                      styles.monthCell,
                      selected && styles.monthCellSelected,
                      disabled && { opacity: 0.35 },
                    ]}
                  >
                    <Text
                      style={[
                        styles.monthCellText,
                        selected && styles.monthCellTextSelected,
                      ]}
                    >
                      {name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        ) : (
          /* Day (Date Set) or Week (Week Set) Calendar Grid */
          <View style={styles.pickerSection}>
            <View style={styles.calHeader}>
              <TouchableOpacity style={styles.calNavBtn} onPress={() => stepCalendarMonth(-1)}>
                <Ionicons name="chevron-back" size={17} color={COLORS.primaryDark} />
              </TouchableOpacity>

              <Text style={styles.calHeaderTitle}>
                {MONTH_NAMES[calendarMonth.monthIndex]} {calendarMonth.year}
              </Text>

              <TouchableOpacity
                style={[styles.calNavBtn, !canNextCalendarMonth && { opacity: 0.35 }]}
                disabled={!canNextCalendarMonth}
                onPress={() => stepCalendarMonth(1)}
              >
                <Ionicons name="chevron-forward" size={17} color={COLORS.primaryDark} />
              </TouchableOpacity>
            </View>

            {/* Quick Today / This Week jump */}
            <View style={styles.quickRow}>
              <TouchableOpacity
                style={styles.quickChip}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setCalendarMonth({ year: todayYear, monthIndex: todayMonth - 1 });
                  if (draftMode === 'day') setDraftDateISO(todayISO);
                  else setDraftWeekISO(todayISO);
                }}
              >
                <Ionicons name="flash-outline" size={13} color={COLORS.primaryDark} />
                <Text style={styles.quickChipText}>
                  {draftMode === 'day' ? 'Jump to Today' : 'This Week'}
                </Text>
              </TouchableOpacity>
              <Text style={styles.selectedPreviewText}>
                {draftMode === 'day'
                  ? formatDisplayDate(draftDateISO, todayISO)
                  : draftWeekBounds.label}
              </Text>
            </View>

            <View style={styles.weekdayRow}>
              {WEEKDAYS_SHORT.map((d) => (
                <Text key={d} style={styles.weekdayText}>
                  {d[0]}
                </Text>
              ))}
            </View>

            <View style={styles.calWeeksStack}>
              {calendarWeeks.map((week, wIdx) => {
                const isSelectedWeek =
                  draftMode === 'week' &&
                  week.bounds &&
                  week.bounds.startISO === draftWeekBounds.startISO;
                const weekFuture = week.bounds && week.bounds.startISO > todayISO;

                return (
                  <View
                    key={`wk-${wIdx}`}
                    style={[
                      styles.calWeekRow,
                      isSelectedWeek && styles.calWeekRowSelected,
                    ]}
                  >
                    {week.cells.map((iso, dIdx) => {
                      if (!iso) return <View key={`blank-${dIdx}`} style={styles.calDayCell} />;
                      const { day } = parseISODate(iso);
                      const isFuture = iso > todayISO;
                      const isSelectedDay = draftMode === 'day' && iso === draftDateISO;
                      const isToday = iso === todayISO;

                      return (
                        <TouchableOpacity
                          key={iso}
                          disabled={draftMode === 'day' ? isFuture : weekFuture}
                          onPress={() => {
                            Haptics.selectionAsync().catch(() => {});
                            if (draftMode === 'day') {
                              setDraftDateISO(iso);
                            } else if (week.bounds) {
                              setDraftWeekISO(week.bounds.startISO);
                            }
                          }}
                          style={[
                            styles.calDayCell,
                            isSelectedDay && styles.calDayCellSelected,
                            isToday && !isSelectedDay && !isSelectedWeek && styles.calDayToday,
                            (draftMode === 'day' ? isFuture : weekFuture) && { opacity: 0.3 },
                          ]}
                        >
                          <Text
                            style={[
                              styles.calDayText,
                              (isSelectedDay || isSelectedWeek) && styles.calDayTextSelected,
                            ]}
                          >
                            {day}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                );
              })}
            </View>
          </View>
        )}
      </LiquidFilterSheet>

      <OrderDetailModal
        order={orders.find((o) => o._id === selectedOrder?._id) || selectedOrder}
        visible={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
        showActivityActor
      />
    </View>
  );
};

export const FinanceScreen = AnalyticsScreen;

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  screenEmbedded: {
    backgroundColor: COLORS.background,
  },
  hero: {
    backgroundColor: '#5B21B6',
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    paddingBottom: 16,
    overflow: 'hidden',
    position: 'relative',
    ...SHADOWS.md,
  },
  heroGlowTopRight: {
    position: 'absolute',
    top: -60,
    right: -40,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: 'rgba(139, 92, 246, 0.45)',
  },
  heroGlowBottomLeft: {
    position: 'absolute',
    bottom: -40,
    left: -50,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: 'rgba(62, 15, 141, 0.55)',
  },
  heroNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  heroIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroIconSpacer: {
    width: 40,
    height: 40,
  },
  heroTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.textWhite,
    letterSpacing: 0.2,
  },
  heroShopTrack: {
    flexDirection: 'row',
    gap: 4,
    marginHorizontal: 14,
    marginBottom: 12,
    padding: 4,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  heroShopBtn: {
    minHeight: 34,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  heroShopBtnActive: {
    backgroundColor: COLORS.surface,
    ...SHADOWS.sm,
  },
  heroShopText: {
    fontSize: 13,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.85)',
  },
  heroShopTextActive: {
    color: COLORS.primaryDark,
    fontWeight: '700',
  },
  heroAmountBlock: {
    alignItems: 'center',
    paddingHorizontal: 20,
    marginBottom: 6,
  },
  heroAmountRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
  },
  heroCurrency: {
    fontSize: 24,
    fontWeight: '700',
    color: 'rgba(255, 255, 255, 0.92)',
    marginRight: 3,
  },
  heroAmountWhole: {
    fontSize: 40,
    lineHeight: 46,
    fontWeight: '800',
    color: COLORS.textWhite,
    letterSpacing: -0.8,
    ...TYPE.tabular,
  },
  heroAmountDec: {
    fontSize: 20,
    fontWeight: '700',
    color: 'rgba(255, 255, 255, 0.8)',
    marginLeft: 1,
    ...TYPE.tabular,
  },
  heroPeriodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  heroStepBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroPeriodPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  heroPeriodLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.94)',
  },
  heroModeTag: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  heroModeTagText: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.textWhite,
    textTransform: 'uppercase',
  },
  chartOuter: {
    paddingHorizontal: 16,
    marginTop: 8,
  },
  chartPlot: {
    width: '100%',
    position: 'relative',
    overflow: 'hidden',
  },
  chartBaseline: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 8,
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  xAxisRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
    paddingHorizontal: 2,
  },
  xAxisText: {
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.72)',
    ...TYPE.tabular,
  },
  body: {
    paddingHorizontal: 14,
    paddingTop: 14,
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  summaryCard: {
    flex: 1,
    minWidth: 0,
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    ...SHADOWS.sm,
  },
  summaryLabel: {
    ...TYPE.caption,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  summaryValue: {
    fontFamily: FONTS.display,
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginTop: 2,
    ...TYPE.tabular,
  },
  summaryMeta: {
    fontSize: 11,
    fontWeight: '500',
    color: COLORS.textLight,
    marginTop: 3,
  },
  paymentsCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    gap: 10,
    ...SHADOWS.sm,
  },
  paymentsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  paymentsCol: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 3,
  },
  paymentsValue: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
    ...TYPE.tabular,
  },
  breakdownDivider: {
    width: StyleSheet.hairlineWidth,
    height: 26,
    backgroundColor: COLORS.border,
  },
  breakdownLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textLight,
  },
  alertsStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 12,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.borderLight,
  },
  alertsStripText: {
    fontSize: 12,
    fontWeight: '700',
    ...TYPE.tabular,
  },
  pager: { gap: 6, marginVertical: 12 },
  pageRange: { ...TYPE.caption, textAlign: 'center', color: COLORS.textSecondary },
  pageButtons: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  pageNumber: { ...TYPE.subhead, ...TYPE.tabular, fontWeight: '700', color: COLORS.textPrimary, flexShrink: 1 },
  jumpButton: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
    minHeight: 44,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  jumpRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 14, borderRadius: 12 },
  pageButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.primarySoft, borderWidth: 1, borderColor: COLORS.primaryBorder, borderRadius: 14 },
  listHeaderRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 10,
  },
  listHeading: {
    ...TYPE.headline,
    color: COLORS.textPrimary,
  },
  toggleRow: {
    flexDirection: 'row',
    gap: 6,
  },
  toggleChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  toggleChipActive: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.primary,
  },
  toggleChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  toggleChipTextActive: {
    color: COLORS.primaryDark,
  },
  sectionsStack: {
    gap: 16,
  },
  dateSectionGroup: {
    gap: 10,
  },
  dateSeparatorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
  },
  dateSeparatorLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
    minWidth: 0,
  },
  dateCalendarIcon: {
    width: 22,
    height: 22,
    borderRadius: 7,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  dateSeparatorTitle: {
    ...TYPE.subhead,
    fontWeight: '700',
    color: COLORS.primaryDark,
    flexShrink: 1,
  },
  dateSeparatorMeta: {
    ...TYPE.caption,
    fontWeight: '700',
    color: COLORS.textSecondary,
    flexShrink: 0,
    ...TYPE.tabular,
  },
  ordersStack: {
    gap: 10,
  },
  orderRowCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    gap: 6,
    ...SHADOWS.sm,
  },
  orderRowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  orderRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  orderNumberText: {
    fontFamily: FONTS.display,
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.primaryDark,
    flexShrink: 0,
    ...TYPE.tabular,
  },
  orderShopPill: {
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    borderRadius: 7,
    paddingHorizontal: 6,
    paddingVertical: 1,
    flexShrink: 0,
  },
  orderShopPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  orderCustomerText: {
    ...TYPE.subhead,
    fontWeight: '600',
    color: COLORS.textPrimary,
    flex: 1,
    minWidth: 0,
  },
  orderItemsText: {
    ...TYPE.footnote,
    color: COLORS.textSecondary,
  },
  orderRowBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.borderLight,
  },
  orderTimeText: {
    ...TYPE.caption,
    fontWeight: '500',
    color: COLORS.textLight,
    ...TYPE.tabular,
  },
  orderAmountWrap: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 5,
  },
  orderAmountHint: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textLight,
  },
  orderAmountText: {
    ...TYPE.headline,
    fontWeight: '800',
    color: COLORS.success,
    ...TYPE.tabular,
  },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    ...SHADOWS.sm,
  },
  emptyTitle: {
    ...TYPE.headline,
    color: COLORS.textPrimary,
    marginTop: 10,
  },
  emptySub: {
    ...TYPE.footnote,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 4,
  },
  modeSwitcher: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 16,
    padding: 4,
    gap: 4,
    marginBottom: 16,
  },
  modeTab: {
    flex: 1,
    minHeight: 40,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  modeTabActive: {
    backgroundColor: COLORS.primary,
  },
  modeTabText: {
    ...TYPE.footnote,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  modeTabTextActive: {
    color: COLORS.textWhite,
  },
  pickerSection: {
    gap: 12,
    marginBottom: 8,
  },
  calHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  calNavBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calHeaderTitle: {
    ...TYPE.headline,
    color: COLORS.textPrimary,
  },
  quickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  quickChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
  },
  quickChipText: {
    ...TYPE.caption,
    color: COLORS.primaryDark,
  },
  selectedPreviewText: {
    ...TYPE.caption,
    color: COLORS.textSecondary,
  },
  weekdayRow: {
    flexDirection: 'row',
  },
  weekdayText: {
    flex: 1,
    textAlign: 'center',
    ...TYPE.caption,
    color: COLORS.textLight,
  },
  calWeeksStack: {
    gap: 4,
  },
  calWeekRow: {
    flexDirection: 'row',
    borderRadius: 12,
    paddingVertical: 2,
  },
  calWeekRowSelected: {
    backgroundColor: COLORS.primary,
  },
  calDayCell: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calDayCellSelected: {
    backgroundColor: COLORS.primary,
  },
  calDayToday: {
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
  },
  calDayText: {
    ...TYPE.subhead,
    fontWeight: '600',
    color: COLORS.textPrimary,
    ...TYPE.tabular,
  },
  calDayTextSelected: {
    color: COLORS.textWhite,
    fontWeight: '700',
  },
  monthGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  monthCell: {
    width: '23%',
    flexGrow: 1,
    minHeight: 44,
    borderRadius: 14,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthCellSelected: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  monthCellText: {
    ...TYPE.subhead,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  monthCellTextSelected: {
    color: COLORS.textWhite,
  },
  applyBtn: {
    minHeight: 48,
    borderRadius: 24,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyBtnText: {
    ...TYPE.headline,
    color: COLORS.textWhite,
  },
});
