// src/screens/AnalyticsScreen.jsx
import React, { useMemo, useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  SafeAreaView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BlurTargetView } from 'expo-blur';
import { COLORS, FONTS, SHADOWS } from '../theme/colors';
import { useApp } from '../context/AppContext';
import { useScreenBlurTarget } from '../context/BlurTargetContext';
import { Header } from '../components/Header';

const COMPLETED_STATUSES = ['ready', 'completed', 'served', 'delivered'];

const IST_DATE_FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const IST_HOUR_FMT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  hourCycle: 'h23',
});

const WEEKDAYS_MON_FIRST = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function toISO(year, monthIndex, day) {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function shiftISO(iso, deltaDays) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  return toISO(dt.getFullYear(), dt.getMonth(), dt.getDate());
}

function getWeekBounds(anchorISO) {
  const [y, m, d] = anchorISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const monOffset = (dt.getDay() + 6) % 7;
  const days = [];
  for (let i = 0; i < 7; i++) {
    const dayDt = new Date(y, m - 1, d - monOffset + i);
    days.push(toISO(dayDt.getFullYear(), dayDt.getMonth(), dayDt.getDate()));
  }
  return { startISO: days[0], endISO: days[6], days };
}

function formatShortDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function formatFullDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function buildPastMonths(todayISO, count = 6) {
  const [ty, tm] = todayISO.split('-').map(Number);
  const months = [];
  for (let offset = 0; offset < count; offset++) {
    const d = new Date(ty, tm - 1 - offset, 1);
    const year = d.getFullYear();
    const month = d.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const leadingBlanks = (d.getDay() + 6) % 7;

    const cells = [];
    for (let i = 0; i < leadingBlanks; i++) {
      cells.push({ key: `blank-${year}-${month}-${i}`, blank: true });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = toISO(year, month, day);
      cells.push({
        key: iso,
        blank: false,
        day,
        iso,
        isFuture: iso > todayISO,
        isToday: iso === todayISO,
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

const AnalyticsDateModal = ({ visible, selectedISO, todayISO, onClose, onSelect }) => {
  const months = useMemo(() => buildPastMonths(todayISO, 6), [todayISO]);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalSheet}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Select Analytics Date</Text>
            <TouchableOpacity style={styles.modalCloseBtn} onPress={onClose}>
              <Ionicons name="close" size={20} color={COLORS.textSecondary} />
            </TouchableOpacity>
          </View>

          <View style={styles.weekHeader}>
            {WEEKDAYS_MON_FIRST.map((day) => (
              <Text key={day} style={styles.weekDayText}>
                {day}
              </Text>
            ))}
          </View>

          <ScrollView contentContainerStyle={styles.calendarContent}>
            {months.map((month) => (
              <View key={month.key} style={styles.monthBlock}>
                <Text style={styles.monthLabel}>{month.label}</Text>
                <View style={styles.daysGrid}>
                  {month.cells.map((cell) => {
                    if (cell.blank) {
                      return <View key={cell.key} style={styles.dayCellWrap} />;
                    }
                    if (cell.isFuture) {
                      return (
                        <View key={cell.key} style={styles.dayCellWrap}>
                          <Text style={styles.dayTextDisabled}>{cell.day}</Text>
                        </View>
                      );
                    }
                    const isSelected = cell.iso === selectedISO;
                    return (
                      <View key={cell.key} style={styles.dayCellWrap}>
                        <TouchableOpacity
                          style={[
                            styles.dayBtn,
                            cell.isToday && !isSelected && styles.dayBtnToday,
                            isSelected && styles.dayBtnSelected,
                          ]}
                          onPress={() => {
                            onSelect(cell.iso);
                            onClose();
                          }}
                          activeOpacity={0.75}
                        >
                          <Text
                            style={[
                              styles.dayText,
                              cell.isToday && !isSelected && styles.dayTextToday,
                              isSelected && styles.dayTextSelected,
                            ]}
                          >
                            {cell.day}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    );
                  })}
                </View>
              </View>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

export const AnalyticsScreen = ({ embedded = false }) => {
  const { orders, items, categories } = useApp();
  const blurTargetRef = useScreenBlurTarget();
  const todayISO = IST_DATE_FMT.format(new Date());
  const [todayYear, todayMonth] = todayISO.split('-').map(Number);

  const [periodMode, setPeriodMode] = useState('today'); // 'today' | 'date' | 'week' | 'month'
  const [selectedDateISO, setSelectedDateISO] = useState(todayISO);
  const [weekAnchorISO, setWeekAnchorISO] = useState(todayISO);
  const [monthCursor, setMonthCursor] = useState({ year: todayYear, monthIndex: todayMonth - 1 });
  const [dateModalOpen, setDateModalOpen] = useState(false);

  const activeRange = useMemo(() => {
    if (periodMode === 'today') {
      return {
        startISO: todayISO,
        endISO: todayISO,
        label: `Today • ${formatShortDate(todayISO)}`,
        revenueLabel: "Today's Revenue",
      };
    }
    if (periodMode === 'date') {
      return {
        startISO: selectedDateISO,
        endISO: selectedDateISO,
        label: formatFullDate(selectedDateISO),
        revenueLabel:
          selectedDateISO === todayISO ? "Today's Revenue" : `${formatShortDate(selectedDateISO)} Revenue`,
      };
    }
    if (periodMode === 'week') {
      const bounds = getWeekBounds(weekAnchorISO);
      return {
        ...bounds,
        label: `${formatShortDate(bounds.startISO)} – ${formatShortDate(bounds.endISO)}`,
        revenueLabel: 'Weekly Revenue',
      };
    }
    const { year, monthIndex } = monthCursor;
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    return {
      startISO: toISO(year, monthIndex, 1),
      endISO: toISO(year, monthIndex, daysInMonth),
      year,
      monthIndex,
      daysInMonth,
      label: `${MONTH_NAMES[monthIndex]} ${year}`,
      revenueLabel: 'Monthly Revenue',
    };
  }, [periodMode, todayISO, selectedDateISO, weekAnchorISO, monthCursor]);

  // Only completed orders ('completed', 'served', 'delivered') within the selected period
  const completedOrdersInRange = useMemo(() => {
    return orders.filter((order) => {
      if (!COMPLETED_STATUSES.includes(order.status)) return false;
      const dateVal = order.createdAt || order.startTime;
      if (!dateVal) return false;
      const d = new Date(dateVal);
      if (isNaN(d.getTime())) return false;
      const orderISO = IST_DATE_FMT.format(d);
      return orderISO >= activeRange.startISO && orderISO <= activeRange.endISO;
    });
  }, [orders, activeRange]);

  const metrics = useMemo(() => {
    const revenue = completedOrdersInRange.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
    const count = completedOrdersInRange.length;
    const durations = completedOrdersInRange
      .filter((o) => Number(o.durationMinutes) > 0)
      .map((o) => Number(o.durationMinutes));
    const avgPrep = durations.length
      ? Math.round(durations.reduce((sum, v) => sum + v, 0) / durations.length)
      : 0;
    const readyCount = completedOrdersInRange.filter((o) =>
      ['ready', 'completed', 'served'].includes(o.status)
    ).length;
    const deliveredCount = completedOrdersInRange.filter((o) => o.status === 'delivered').length;

    return {
      revenue,
      count,
      avgOrderValue: count > 0 ? Math.round(revenue / count) : 0,
      avgPrepMinutes: avgPrep,
      readyCount,
      deliveredCount,
    };
  }, [completedOrdersInRange]);

  // Chart data adapted for Today/Date (hourly), Week (Mon-Sun), or Month (Weeks 1-5)
  const chartModel = useMemo(() => {
    if (periodMode === 'today' || periodMode === 'date') {
      const buckets = [
        { label: '10 AM', startH: 0, endH: 11, orders: 0 },
        { label: '12 PM', startH: 11, endH: 13, orders: 0 },
        { label: '2 PM', startH: 13, endH: 15, orders: 0 },
        { label: '4 PM', startH: 15, endH: 17, orders: 0 },
        { label: '6 PM', startH: 17, endH: 19, orders: 0 },
        { label: '8 PM', startH: 19, endH: 24, orders: 0 },
      ];

      completedOrdersInRange.forEach((o) => {
        const d = new Date(o.createdAt || o.startTime);
        const h = Number(IST_HOUR_FMT.format(d));
        const b = buckets.find((slot) => h >= slot.startH && h < slot.endH);
        if (b) b.orders += 1;
      });

      const maxOrders = Math.max(1, ...buckets.map((b) => b.orders));
      const bars = buckets.map((b) => ({
        label: b.label,
        orders: b.orders,
        height: b.orders > 0 ? Math.max(20, Math.round((b.orders / maxOrders) * 100)) : 8,
      }));
      const top = [...bars].sort((a, b) => b.orders - a.orders)[0];

      return {
        title: 'Peak Completed Hours',
        subtitle: `Completed orders on ${periodMode === 'today' ? 'today' : formatShortDate(selectedDateISO)}`,
        peakLabel: top && top.orders > 0 ? `Peak: ${top.label}` : 'No Completed Orders',
        bars,
      };
    }

    if (periodMode === 'week') {
      const days = activeRange.days || [];
      const barsRaw = days.map((iso, idx) => ({
        iso,
        label: WEEKDAYS_MON_FIRST[idx],
        orders: 0,
      }));

      completedOrdersInRange.forEach((o) => {
        const orderISO = IST_DATE_FMT.format(new Date(o.createdAt || o.startTime));
        const slot = barsRaw.find((b) => b.iso === orderISO);
        if (slot) slot.orders += 1;
      });

      const maxOrders = Math.max(1, ...barsRaw.map((b) => b.orders));
      const bars = barsRaw.map((b) => ({
        label: b.label,
        orders: b.orders,
        height: b.orders > 0 ? Math.max(20, Math.round((b.orders / maxOrders) * 100)) : 8,
      }));
      const top = [...bars].sort((a, b) => b.orders - a.orders)[0];

      return {
        title: 'Weekly Completed Orders',
        subtitle: activeRange.label,
        peakLabel: top && top.orders > 0 ? `Best Day: ${top.label}` : 'No Completed Orders',
        bars,
      };
    }

    // Month mode: Group into Weeks 1..5
    const buckets = [
      { label: 'Wk 1', minD: 1, maxD: 7, orders: 0 },
      { label: 'Wk 2', minD: 8, maxD: 14, orders: 0 },
      { label: 'Wk 3', minD: 15, maxD: 21, orders: 0 },
      { label: 'Wk 4', minD: 22, maxD: 28, orders: 0 },
      { label: 'Wk 5', minD: 29, maxD: 31, orders: 0 },
    ];

    completedOrdersInRange.forEach((o) => {
      const orderISO = IST_DATE_FMT.format(new Date(o.createdAt || o.startTime));
      const dayNum = Number(orderISO.split('-')[2]);
      const slot = buckets.find((b) => dayNum >= b.minD && dayNum <= b.maxD);
      if (slot) slot.orders += 1;
    });

    const maxOrders = Math.max(1, ...buckets.map((b) => b.orders));
    const bars = buckets.map((b) => ({
      label: b.label,
      orders: b.orders,
      height: b.orders > 0 ? Math.max(20, Math.round((b.orders / maxOrders) * 100)) : 8,
    }));
    const top = [...bars].sort((a, b) => b.orders - a.orders)[0];

    return {
      title: 'Monthly Completed Orders',
      subtitle: activeRange.label,
      peakLabel: top && top.orders > 0 ? `Peak: ${top.label}` : 'No Completed Orders',
      bars,
    };
  }, [periodMode, selectedDateISO, activeRange, completedOrdersInRange]);

  // Top Selling Cakes computed strictly from completed orders in the selected period
  const topSellers = useMemo(() => {
    const catMap = {};
    (categories || []).forEach((c) => {
      catMap[c._id] = c.name;
    });
    const itemCatMap = {};
    (items || []).forEach((it) => {
      itemCatMap[it.name] = catMap[it.categoryId] || 'Cake Special';
    });

    const itemMap = {};
    completedOrdersInRange.forEach((o) => {
      (o.items || []).forEach((it) => {
        const key = it.name || 'Special Cake';
        if (!itemMap[key]) {
          itemMap[key] = {
            name: key,
            category: itemCatMap[key] || 'Cake Special',
            sold: 0,
            revenue: 0,
          };
        }
        const qty = Number(it.qty) || 1;
        itemMap[key].sold += qty;
        itemMap[key].revenue += (Number(it.price) || 0) * qty;
      });
    });

    const list = Object.values(itemMap);
    if (list.length === 0) return [];
    list.sort((a, b) => b.sold - a.sold);
    const totalSold = list.reduce((s, i) => s + i.sold, 0) || 1;
    return list.slice(0, 5).map((it) => ({
      name: it.name,
      category: it.category,
      sold: it.sold,
      revenue: `₹${it.revenue.toLocaleString()}`,
      percentage: Math.round((it.sold / totalSold) * 100),
    }));
  }, [completedOrdersInRange, items, categories]);

  const stepMonth = (delta) => {
    setMonthCursor((prev) => {
      const next = new Date(prev.year, prev.monthIndex + delta, 1);
      const nextYear = next.getFullYear();
      const nextMonthIdx = next.getMonth();
      if (nextYear > todayYear || (nextYear === todayYear && nextMonthIdx > todayMonth - 1)) {
        return prev;
      }
      return { year: nextYear, monthIndex: nextMonthIdx };
    });
  };

  const canStepNext =
    periodMode === 'date'
      ? selectedDateISO < todayISO
      : periodMode === 'week'
      ? activeRange.endISO < todayISO
      : periodMode === 'month'
      ? monthCursor.year < todayYear || monthCursor.monthIndex < todayMonth - 1
      : false;

  const handleStepPeriod = (delta) => {
    if (periodMode === 'date') {
      const next = shiftISO(selectedDateISO, delta);
      if (next <= todayISO) setSelectedDateISO(next);
    } else if (periodMode === 'week') {
      const nextAnchor = shiftISO(weekAnchorISO, delta * 7);
      const nextBounds = getWeekBounds(nextAnchor);
      if (nextBounds.startISO <= todayISO) setWeekAnchorISO(nextAnchor);
    } else if (periodMode === 'month') {
      stepMonth(delta);
    }
  };

  const Wrapper = embedded ? View : SafeAreaView;

  return (
    <Wrapper style={[styles.safeArea, embedded && styles.safeAreaEmbedded]}>
      {!embedded && <Header />}

      <BlurTargetView ref={blurTargetRef} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Period Filter Switcher */}
        <View style={styles.periodCard}>
          <View style={styles.segmentRow}>
            {[
              { key: 'today', label: 'Today' },
              { key: 'date', label: 'Date' },
              { key: 'week', label: 'Week' },
              { key: 'month', label: 'Month' },
            ].map((tab) => {
              const active = periodMode === tab.key;
              return (
                <TouchableOpacity
                  key={tab.key}
                  style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                  onPress={() => setPeriodMode(tab.key)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Date / Week / Month Navigator */}
          <View style={styles.rangeNavigator}>
            {periodMode !== 'today' ? (
              <TouchableOpacity
                style={styles.navArrowBtn}
                onPress={() => handleStepPeriod(-1)}
                accessibilityLabel="Previous period"
              >
                <Ionicons name="chevron-back" size={16} color={COLORS.primaryDark} />
              </TouchableOpacity>
            ) : (
              <View style={styles.navSpacer} />
            )}

            <TouchableOpacity
              style={styles.rangeCenterBtn}
              disabled={periodMode !== 'date'}
              onPress={() => periodMode === 'date' && setDateModalOpen(true)}
              activeOpacity={0.75}
            >
              <Ionicons name="calendar-outline" size={14} color={COLORS.primary} />
              <Text style={styles.rangeLabelText}>{activeRange.label}</Text>
              {periodMode === 'date' && (
                <Ionicons name="chevron-down" size={13} color={COLORS.textSecondary} />
              )}
            </TouchableOpacity>

            {periodMode !== 'today' ? (
              <TouchableOpacity
                style={[styles.navArrowBtn, !canStepNext && { opacity: 0.35 }]}
                disabled={!canStepNext}
                onPress={() => canStepNext && handleStepPeriod(1)}
                accessibilityLabel="Next period"
              >
                <Ionicons name="chevron-forward" size={16} color={COLORS.primaryDark} />
              </TouchableOpacity>
            ) : (
              <View style={styles.navSpacer} />
            )}
          </View>

          <Text style={styles.completedOnlyNote}>
            Showing completed &amp; delivered orders only
          </Text>
        </View>

        {/* Metric Cards Grid */}
        <View style={styles.metricsGrid}>
          <View style={styles.metricCard}>
            <View style={styles.metricIconWrap}>
              <Ionicons name="cash-outline" size={18} color={COLORS.primary} />
            </View>
            <Text style={styles.metricLabel}>{activeRange.revenueLabel}</Text>
            <Text style={styles.metricValue}>₹{metrics.revenue.toLocaleString()}</Text>
          </View>

          <View style={styles.metricCard}>
            <View style={[styles.metricIconWrap, { backgroundColor: COLORS.successLight }]}>
              <Ionicons name="checkmark-done-outline" size={18} color={COLORS.success} />
            </View>
            <Text style={styles.metricLabel}>Completed Orders</Text>
            <Text style={styles.metricValue}>{metrics.count}</Text>
            <Text style={styles.metricSub}>Ready &amp; delivered</Text>
          </View>

          <View style={styles.metricCard}>
            <View style={[styles.metricIconWrap, { backgroundColor: COLORS.infoLight }]}>
              <Ionicons name="pie-chart-outline" size={18} color={COLORS.info} />
            </View>
            <Text style={styles.metricLabel}>Avg. Order Value</Text>
            <Text style={styles.metricValue}>₹{metrics.avgOrderValue}</Text>
            <Text style={styles.metricSub}>Per completed order</Text>
          </View>

          <View style={styles.metricCard}>
            <View style={[styles.metricIconWrap, { backgroundColor: COLORS.primaryLight }]}>
              <Ionicons name="timer-outline" size={18} color={COLORS.accent} />
            </View>
            <Text style={styles.metricLabel}>Avg. Kitchen Speed</Text>
            <Text style={styles.metricValue}>{metrics.avgPrepMinutes} mins</Text>
            <Text style={styles.metricSub}>Order to ready</Text>
          </View>
        </View>

        {/* Volume Breakdown Chart */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={styles.sectionTitle}>{chartModel.title}</Text>
              <Text style={styles.sectionSubtitle}>{chartModel.subtitle}</Text>
            </View>
            <View style={styles.peakPill}>
              <Ionicons name="sparkles" size={11} color={COLORS.primaryDark} />
              <Text style={styles.peakPillText}>{chartModel.peakLabel}</Text>
            </View>
          </View>

          <View style={styles.barChartContainer}>
            {chartModel.bars.map((item, idx) => (
              <View key={idx} style={styles.barColumn}>
                <Text style={styles.barValue}>{item.orders}</Text>
                <View style={styles.barTrack}>
                  <View
                    style={[
                      styles.barFill,
                      {
                        height: `${item.height}%`,
                        backgroundColor:
                          item.orders > 0 && item.height >= 75 ? COLORS.primary : COLORS.primaryLight,
                      },
                    ]}
                  />
                </View>
                <Text style={styles.barHour}>{item.label}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* Completed Orders Stage Split */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Completed Orders Breakdown</Text>
          <Text style={styles.sectionSubtitle}>Ready for pickup vs. delivered in this period</Text>

          <View style={styles.ratioBar}>
            <View
              style={[
                styles.ratioSegment,
                { flex: Math.max(1, metrics.deliveredCount), backgroundColor: COLORS.success },
              ]}
            />
            <View
              style={[
                styles.ratioSegment,
                { flex: Math.max(1, metrics.readyCount), backgroundColor: COLORS.primary },
              ]}
            />
          </View>

          <View style={styles.legendRow}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: COLORS.success }]} />
              <Text style={styles.legendText}>Delivered ({metrics.deliveredCount})</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: COLORS.primary }]} />
              <Text style={styles.legendText}>Ready ({metrics.readyCount})</Text>
            </View>
          </View>
        </View>

        {/* Top 5 Best Selling Cakes */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Top Selling Cakes</Text>
          <Text style={styles.sectionSubtitle}>Best performers from completed orders</Text>

          <View style={styles.sellersList}>
            {topSellers.length === 0 ? (
              <View style={{ paddingVertical: 20, alignItems: 'center' }}>
                <Ionicons name="stats-chart-outline" size={30} color={COLORS.textLight} />
                <Text style={{ fontSize: 13, color: COLORS.textSecondary, marginTop: 8, fontWeight: '600' }}>
                  No Completed Cake Sales
                </Text>
                <Text style={{ fontSize: 11, color: COLORS.textLight, marginTop: 2, textAlign: 'center' }}>
                  Completed orders in this period will populate the leaderboard.
                </Text>
              </View>
            ) : (
              topSellers.map((cake, idx) => (
                <View key={idx} style={styles.sellerRow}>
                  <View style={styles.rankBadge}>
                    <Text style={styles.rankText}>#{idx + 1}</Text>
                  </View>
                  <View style={{ flex: 1, marginHorizontal: 10 }}>
                    <Text style={styles.cakeName}>{cake.name}</Text>
                    <Text style={styles.cakeCategory}>
                      {cake.category} • {cake.sold} {cake.sold === 1 ? 'cake' : 'cakes'}
                    </Text>
                    <View style={styles.progressBar}>
                      <View
                        style={[
                          styles.progressFill,
                          { width: `${cake.percentage}%`, backgroundColor: COLORS.primary },
                        ]}
                      />
                    </View>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.cakeRevenue}>{cake.revenue}</Text>
                    <Text style={styles.cakeShare}>{cake.percentage}% share</Text>
                  </View>
                </View>
              ))
            )}
          </View>
        </View>
      </ScrollView>
      </BlurTargetView>

      <AnalyticsDateModal
        visible={dateModalOpen}
        selectedISO={selectedDateISO}
        todayISO={todayISO}
        onClose={() => setDateModalOpen(false)}
        onSelect={setSelectedDateISO}
      />
    </Wrapper>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  safeAreaEmbedded: {
    backgroundColor: 'transparent',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 112,
  },
  periodCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    padding: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    gap: 10,
    ...SHADOWS.sm,
  },
  segmentRow: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: 'center',
  },
  segmentBtnActive: {
    backgroundColor: COLORS.surface,
    ...SHADOWS.sm,
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  segmentTextActive: {
    color: COLORS.primaryDark,
    fontWeight: '700',
  },
  rangeNavigator: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  navArrowBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navSpacer: {
    width: 32,
  },
  rangeCenterBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: COLORS.background,
  },
  rangeLabelText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  completedOnlyNote: {
    fontSize: 11,
    fontWeight: '500',
    color: COLORS.textLight,
    textAlign: 'center',
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 16,
  },
  metricCard: {
    flex: 1,
    minWidth: '45%',
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    ...SHADOWS.sm,
  },
  metricIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  metricLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
    letterSpacing: 0.2,
    marginBottom: 4,
  },
  metricValue: {
    fontFamily: FONTS.display,
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  metricSub: {
    fontSize: 11,
    color: COLORS.textLight,
    marginTop: 4,
  },
  sectionCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    ...SHADOWS.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  sectionTitle: {
    fontFamily: FONTS.display,
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.textPrimary,
    letterSpacing: -0.2,
  },
  sectionSubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  peakPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    paddingVertical: 4,
    paddingHorizontal: 9,
    borderRadius: 10,
    gap: 4,
  },
  peakPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  barChartContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    height: 140,
    paddingTop: 10,
    paddingHorizontal: 4,
  },
  barColumn: {
    alignItems: 'center',
    flex: 1,
  },
  barValue: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 4,
  },
  barTrack: {
    width: 22,
    height: 90,
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 8,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  barFill: {
    width: '100%',
    borderRadius: 8,
  },
  barHour: {
    fontSize: 10,
    fontWeight: '500',
    color: COLORS.textSecondary,
    marginTop: 6,
  },
  ratioBar: {
    flexDirection: 'row',
    height: 12,
    borderRadius: 6,
    overflow: 'hidden',
    marginTop: 14,
    marginBottom: 12,
    gap: 2,
  },
  ratioSegment: {
    height: '100%',
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  sellersList: {
    marginTop: 12,
  },
  sellerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  rankBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  cakeName: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  cakeCategory: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  progressBar: {
    height: 4,
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 2,
    marginTop: 5,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
  },
  cakeRevenue: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primaryDark,
    fontVariant: ['tabular-nums'],
  },
  cakeShare: {
    fontSize: 10,
    color: COLORS.textLight,
    marginTop: 2,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(24, 17, 38, 0.52)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '82%',
    paddingBottom: Platform.OS === 'ios' ? 24 : 12,
    ...SHADOWS.lg,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  modalTitle: {
    fontFamily: FONTS.display,
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekHeader: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  weekDayText: {
    width: `${100 / 7}%`,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  calendarContent: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 18,
  },
  monthBlock: {
    marginBottom: 6,
  },
  monthLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  daysGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCellWrap: {
    width: `${100 / 7}%`,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayBtnToday: {
    borderWidth: 2,
    borderColor: COLORS.primary,
  },
  dayBtnSelected: {
    backgroundColor: COLORS.primary,
  },
  dayText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  dayTextDisabled: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.disabled,
  },
  dayTextToday: {
    color: COLORS.primaryDark,
    fontWeight: '700',
  },
  dayTextSelected: {
    color: COLORS.textWhite,
    fontWeight: '700',
  },
});
