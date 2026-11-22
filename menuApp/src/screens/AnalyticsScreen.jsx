// src/screens/AnalyticsScreen.jsx
import React, { useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  SafeAreaView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, SHADOWS } from '../theme/colors';
import { useApp } from '../context/AppContext';
import { Header } from '../components/Header';

export const AnalyticsScreen = () => {
  const { stats, orders, items, categories } = useApp();

  // Hourly volume calculated dynamically from real orders in database
  const hourlyData = useMemo(() => {
    const buckets = [
      { hour: '10 AM', startH: 9, endH: 11, orders: 0 },
      { hour: '12 PM', startH: 11, endH: 13, orders: 0 },
      { hour: '2 PM', startH: 13, endH: 15, orders: 0 },
      { hour: '4 PM', startH: 15, endH: 17, orders: 0 },
      { hour: '6 PM', startH: 17, endH: 19, orders: 0 },
      { hour: '8 PM', startH: 19, endH: 21, orders: 0 },
    ];

    orders.forEach((o) => {
      const dateVal = o.createdAt || o.startTime;
      if (!dateVal) return;
      const d = new Date(dateVal);
      if (isNaN(d.getTime())) return;
      const h = d.getHours();
      const b = buckets.find((b) => h >= b.startH && h < b.endH);
      if (b) b.orders += 1;
    });

    const maxOrders = Math.max(1, ...buckets.map((b) => b.orders));
    return buckets.map((b) => ({
      hour: b.hour,
      orders: b.orders,
      height: b.orders > 0 ? Math.max(20, Math.round((b.orders / maxOrders) * 100)) : 10,
    }));
  }, [orders]);

  const peakHourText = useMemo(() => {
    const sorted = [...hourlyData].sort((a, b) => b.orders - a.orders);
    if (!sorted[0] || sorted[0].orders === 0) return 'No Peak Data';
    return `Peak: ${sorted[0].hour}`;
  }, [hourlyData]);

  // Dynamically compute Best Selling Cakes leaderboard from live database orders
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
    orders.forEach((o) => {
      if (o.status === 'cancelled') return;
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
        itemMap[key].sold += Number(it.qty) || 1;
        itemMap[key].revenue += (Number(it.price) || 0) * (Number(it.qty) || 1);
      });
    });

    const list = Object.values(itemMap);
    if (list.length === 0) {
      return [];
    }
    list.sort((a, b) => b.sold - a.sold);
    const totalSold = list.reduce((s, i) => s + i.sold, 0) || 1;
    return list.slice(0, 5).map((it) => ({
      name: it.name,
      category: it.category,
      sold: it.sold,
      revenue: `₹${it.revenue.toLocaleString()}`,
      percentage: Math.round((it.sold / totalSold) * 100),
    }));
  }, [orders, items, categories]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <Header
        title="Analytics & Sales Stats"
        subtitle="Real-time revenue, kitchen speed, and cake performance"
      />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Metric Cards Grid */}
        <View style={styles.metricsGrid}>
          {/* Revenue */}
          <View style={[styles.metricCard, { borderLeftColor: COLORS.primary, borderLeftWidth: 4 }]}>
            <View style={styles.metricIconWrap}>
              <Ionicons name="cash" size={20} color={COLORS.primary} />
            </View>
            <Text style={styles.metricLabel}>Today's Revenue</Text>
            <Text style={styles.metricValue}>₹{stats.todayRevenue.toLocaleString()}</Text>
            <Text style={styles.metricTrend}>↑ +18% vs yesterday</Text>
          </View>

          {/* Total Orders */}
          <View style={[styles.metricCard, { borderLeftColor: COLORS.info, borderLeftWidth: 4 }]}>
            <View style={[styles.metricIconWrap, { backgroundColor: COLORS.infoLight }]}>
              <Ionicons name="receipt" size={20} color={COLORS.info} />
            </View>
            <Text style={styles.metricLabel}>Total Orders Today</Text>
            <Text style={styles.metricValue}>{stats.totalOrdersToday}</Text>
            <Text style={styles.metricSub}>Active in system</Text>
          </View>

          {/* Average Order Value */}
          <View style={[styles.metricCard, { borderLeftColor: COLORS.success, borderLeftWidth: 4 }]}>
            <View style={[styles.metricIconWrap, { backgroundColor: COLORS.successLight }]}>
              <Ionicons name="pie-chart" size={20} color={COLORS.success} />
            </View>
            <Text style={styles.metricLabel}>Avg. Order Value</Text>
            <Text style={styles.metricValue}>₹{stats.averageOrderValue}</Text>
            <Text style={styles.metricSub}>Per transaction</Text>
          </View>

          {/* Average Prep Time */}
          <View style={[styles.metricCard, { borderLeftColor: COLORS.accent, borderLeftWidth: 4 }]}>
            <View style={[styles.metricIconWrap, { backgroundColor: '#FEF3C7' }]}>
              <Ionicons name="timer" size={20} color={COLORS.accent} />
            </View>
            <Text style={styles.metricLabel}>Avg. Kitchen Speed</Text>
            <Text style={styles.metricValue}>{stats.avgPrepTimeMinutes} mins</Text>
            <Text style={styles.metricSub}>Order to ready</Text>
          </View>
        </View>

        {/* Hourly Peak Time Chart */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <View>
              <Text style={styles.sectionTitle}>Peak Order Hours (Today)</Text>
              <Text style={styles.sectionSubtitle}>Busiest order times for kitchen staffing</Text>
            </View>
            <View style={styles.peakPill}>
              <Ionicons name="flame" size={12} color={COLORS.primaryDark} />
              <Text style={styles.peakPillText}>{peakHourText}</Text>
            </View>
          </View>

          <View style={styles.barChartContainer}>
            {hourlyData.map((item, idx) => (
              <View key={idx} style={styles.barColumn}>
                <Text style={styles.barValue}>{item.orders}</Text>
                <View style={styles.barTrack}>
                  <View
                    style={[
                      styles.barFill,
                      {
                        height: `${item.height}%`,
                        backgroundColor: item.height >= 80 ? COLORS.primary : COLORS.primaryLight,
                      },
                    ]}
                  />
                </View>
                <Text style={styles.barHour}>{item.hour}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* Order Status Breakdown */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Order Fulfillment Ratio</Text>
          <Text style={styles.sectionSubtitle}>Breakdown across current workflow stages</Text>

          <View style={styles.ratioBar}>
            <View
              style={[
                styles.ratioSegment,
                { flex: Math.max(1, stats.completedCount + stats.deliveredCount), backgroundColor: COLORS.success },
              ]}
            />
            <View
              style={[
                styles.ratioSegment,
                { flex: Math.max(1, stats.cookingCount), backgroundColor: COLORS.info },
              ]}
            />
            <View
              style={[
                styles.ratioSegment,
                { flex: Math.max(1, stats.pendingCount), backgroundColor: COLORS.accent },
              ]}
            />
          </View>

          <View style={styles.legendRow}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: COLORS.success }]} />
              <Text style={styles.legendText}>
                Ready & Delivered ({stats.completedCount + stats.deliveredCount})
              </Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: COLORS.info }]} />
              <Text style={styles.legendText}>In Kitchen ({stats.cookingCount})</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: COLORS.accent }]} />
              <Text style={styles.legendText}>Pending ({stats.pendingCount})</Text>
            </View>
          </View>
        </View>

        {/* Top 5 Best Selling Cakes */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Top Selling Cakes & Bakes</Text>
          <Text style={styles.sectionSubtitle}>Highest demand items driving revenue</Text>

          <View style={styles.sellersList}>
            {topSellers.length === 0 ? (
              <View style={{ paddingVertical: 20, alignItems: 'center' }}>
                <Ionicons name="stats-chart-outline" size={32} color={COLORS.textLight} />
                <Text style={{ fontSize: 13, color: COLORS.textSecondary, marginTop: 8, fontWeight: '600' }}>
                  No Cake Sales Recorded Yet
                </Text>
                <Text style={{ fontSize: 11, color: COLORS.textLight, marginTop: 2, textAlign: 'center' }}>
                  Live sales leaderboard will populate as customer orders are placed.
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
                    <Text style={styles.cakeCategory}>{cake.category} • {cake.sold} {cake.sold === 1 ? 'order' : 'orders'}</Text>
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
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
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
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    ...SHADOWS.sm,
  },
  metricIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  metricLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
    marginBottom: 2,
  },
  metricValue: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  metricTrend: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.success,
    marginTop: 4,
  },
  metricSub: {
    fontSize: 10,
    color: COLORS.textLight,
    marginTop: 4,
  },
  sectionCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 16,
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
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  sectionSubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  peakPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primaryLight,
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 6,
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
    paddingHorizontal: 6,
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
    borderRadius: 6,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  barFill: {
    width: '100%',
    borderRadius: 6,
  },
  barHour: {
    fontSize: 10,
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
    gap: 12,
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
    fontSize: 11,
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
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankText: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  cakeName: {
    fontSize: 13,
    fontWeight: '700',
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
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  cakeShare: {
    fontSize: 10,
    color: COLORS.textLight,
    marginTop: 2,
  },
});
