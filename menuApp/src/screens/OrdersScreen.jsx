import { ShopSelector } from '../components/ChillerControls';
import { inShop, deliveryList, isActiveOrder, matchesOrderReference } from '../productionBoard';
// src/screens/OrdersScreen.jsx
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ScrollView as RNGHScrollView } from 'react-native-gesture-handler';
import Animated, { Easing, LinearTransition, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { BlurTargetView } from 'expo-blur';
import { COLORS, SHADOWS, TYPE } from '../theme/colors';
import { useApp } from '../context/AppContext';
import { useScreenBlurTarget } from '../context/BlurTargetContext';
import { Header } from '../components/Header';
import { OrderCard } from '../components/OrderCard';
import { OrderDetailModal } from '../components/OrderDetailModal';
import { CreateOrderModal } from '../components/CreateOrderModal';
import { LiquidGlassSurface } from '../components/LiquidGlassSurface';
import { LiquidFilterSheet } from '../components/LiquidFilterSheet';
import { PressableScale } from '../components/PressableScale';

const LIST_LAYOUT = LinearTransition.duration(260).easing(Easing.bezier(0.23, 1, 0.32, 1));
const renderGestureScrollView = (props) => <RNGHScrollView {...props} />;

const FILTER_TABS = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'To Make', countKey: 'pendingCount' },
  { key: 'cooking', label: 'Making', countKey: 'cookingCount' },
  { key: 'ready', label: 'Ready', countKey: 'completedCount' },
];

export const OrdersScreen = ({ embedded = false, openId, navigation }) => {
  const {
    orders, lastSync, shop, orderShop, setOrderFilter,
    loading,
    activeStatusFilter,
    setActiveStatusFilter,
    refreshData,
    isServerConnected,
    serverError,
    checkServerConnection,
    isCheckingConnection,
  } = useApp();

  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const listTargetRef = useScreenBlurTarget(!embedded);
  const ListFrame = embedded ? View : BlurTargetView;
  const listFrameProps = embedded ? {} : { ref: listTargetRef };

  const [searchQuery, setSearchQuery] = useState('');
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [draftShop, setDraftShop] = useState(orderShop);
  const [draftPayment, setDraftPayment] = useState('all');
  const [draftStatus, setDraftStatus] = useState(activeStatusFilter);

  const [localOrder, setSelectedOrder] = useState(null);
  const selectedOrder = openId ? orders.find(o => o._id === openId) : localOrder;
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const openNewOrderModal = () => {
    setEditingOrder(null);
    setIsCreateModalOpen(true);
  };

  const openEditOrderModal = (order) => {
    setEditingOrder(order);
    setIsCreateModalOpen(true);
  };

  const openFilterSheet = () => {
    setDraftShop(orderShop);
    setDraftStatus(activeStatusFilter);
    setDraftPayment(paymentFilter);
    setFilterSheetOpen(true);
  };

  const applyFilterSheet = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setActiveStatusFilter(draftStatus);
    setOrderFilter(draftShop);
    setPaymentFilter(draftPayment);
    setFilterSheetOpen(false);
  };

  const resetAllFilters = () => {
    Haptics.selectionAsync().catch(() => {});
    setDraftStatus('all');
    setActiveStatusFilter('all');
    setOrderFilter(null);
    setPaymentFilter('all');
    setSearchQuery('');
    setFilterSheetOpen(false);
  };

  const onRefresh = async () => {
    setRefreshing(true);
    if (refreshData) {
      await refreshData();
    }
    setRefreshing(false);
  };

  const activeFilterCount = Number(orderShop !== shop) + Number(activeStatusFilter !== 'all') + Number(paymentFilter !== 'all');

  const filteredOrders = useMemo(() => {
    return deliveryList(orders.filter((order) => {
      if (!inShop(order, orderShop)) return false;
      if (activeStatusFilter !== 'all' && order.status !== activeStatusFilter) {
        return false;
      }

      if (paymentFilter !== 'all' && order.paymentStatus !== paymentFilter) return false;
      if (!isActiveOrder(order)) return false;
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const matchesName = (order.customerName || order.name || '').toLowerCase().includes(query);
        const matchesPhone =
          (order.phone || '').includes(query) ||
          (order.additionalPhone || '').includes(query);
        const matchesTable = (order.table || '').toLowerCase().includes(query);
        return matchesOrderReference(order, query) || matchesName || matchesPhone || matchesTable;
      }

      return true;
    }), lastSync);
  }, [orders, orderShop, paymentFilter, activeStatusFilter, searchQuery, lastSync]);

  const bottomListClearance = 104 + Math.max(insets.bottom, 12);

  return (
    <View style={styles.safeArea}>
      {!embedded && <Header />}

      <View style={styles.bodyFrame}>
        {/* Top Search & Status Filter Controls */}
        <View style={styles.topControls}>
          <View style={styles.topBar}>
            <LiquidGlassSurface
              radius={22}
              intensity={62}
              tone="light"
              blurTarget={null}
              style={styles.searchGlass}
              contentStyle={styles.searchBar}
            >
              <Ionicons name="search" size={16} color={COLORS.textSecondary} />
              <TextInput
                style={styles.searchInput}
                placeholder="Search"
                placeholderTextColor={COLORS.textLight}
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
              {searchQuery.length > 0 && (
                <PressableScale
                  onPress={() => setSearchQuery('')}
                  hitSlop={12}
                  accessibilityLabel="Clear search"
                >
                  <Ionicons name="close-circle" size={17} color={COLORS.textLight} />
                </PressableScale>
              )}
            </LiquidGlassSurface>

            <PressableScale
              onPress={openFilterSheet}
              haptic="selection"
              accessibilityLabel="Open order filters"
            >
              <LiquidGlassSurface
                radius={22}
                intensity={64}
                tone="light"
                blurTarget={null}
                contentStyle={[
                  styles.filterGlassBtn,
                  activeFilterCount > 0 && styles.filterGlassBtnActive,
                ]}
              >
                <Ionicons
                  name="options-outline"
                  size={18}
                  color={activeFilterCount > 0 ? COLORS.primary : COLORS.textPrimary}
                />
                {activeFilterCount > 0 && (
                  <View style={styles.filterBadge}>
                    <Text style={styles.filterBadgeText}>{activeFilterCount}</Text>
                  </View>
                )}
              </LiquidGlassSurface>
            </PressableScale>

            <PressableScale
              style={styles.newOrderBtn}
              onPress={openNewOrderModal}
              haptic="light"
              accessibilityLabel="Create new order"
            >
              <Ionicons name="add" size={19} color={COLORS.textWhite} />
              <Text style={styles.newOrderBtnText}>New</Text>
            </PressableScale>
          </View>
        </View>

        {/* Scrollable Cards Layer clipped cleanly below the top controls */}
        <ListFrame {...listFrameProps} style={styles.listFrame}>
          <Animated.FlatList
            data={loading && orders.length === 0 ? [] : filteredOrders}
            keyExtractor={({ order }) => order._id}
            itemLayoutAnimation={reducedMotion ? undefined : LIST_LAYOUT}
            renderScrollComponent={renderGestureScrollView}
            renderItem={({ item, index }) => {
              const { group, order } = item;
              const showGroup = !index || group !== filteredOrders[index - 1].group;
              const isOverdueGroup = group.startsWith('Overdue');
              return (
                <View>
                  {showGroup && (
                    <View style={[styles.dateDivider, index > 0 && styles.dateDividerSpaced]}>
                      <View style={[styles.dateDividerLine, isOverdueGroup && styles.dateDividerLineOverdue]} />
                      <Text style={[styles.dateDividerText, isOverdueGroup && styles.dateDividerTextOverdue]}>
                        {group}
                      </Text>
                      <View style={[styles.dateDividerLine, isOverdueGroup && styles.dateDividerLineOverdue]} />
                    </View>
                  )}
                  <OrderCard order={order} overdue={item.overdue} onPress={() => setSelectedOrder(order)} />
                </View>
              );
            }}
            contentContainerStyle={[
              styles.listContent,
              { paddingBottom: bottomListClearance },
            ]}
        ListHeaderComponent={
          activeStatusFilter !== 'all' ? (
            <View style={styles.filterHeaderRow}>
              <Text style={styles.activeFilterNote}>{activeStatusFilter}</Text>
              <Text style={styles.largeCount}>
                {filteredOrders.length} {filteredOrders.length === 1 ? 'order' : 'orders'}
              </Text>
            </View>
          ) : null
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[COLORS.primary]}
            tintColor={COLORS.primary}
          />
        }
        ListEmptyComponent={
          loading && orders.length === 0 ? (
            <View style={styles.loadingWrap}>
              {[0, 1, 2].map((idx) => (
                <View key={idx} style={styles.skeletonCard}>
                  <View style={styles.skeletonTop}>
                    <View style={styles.skeletonPillSm} />
                    <View style={styles.skeletonPillMd} />
                  </View>
                  <View style={styles.skeletonLineWide} />
                  <View style={styles.skeletonBox} />
                  <View style={styles.skeletonFooter}>
                    <View style={styles.skeletonPrice} />
                    <View style={styles.skeletonBtn} />
                  </View>
                </View>
              ))}
              <View style={styles.loadingFooter}>
                <ActivityIndicator size="small" color={COLORS.primary} />
                <Text style={styles.loadingLabel}>Syncing live studio orders…</Text>
              </View>
            </View>
          ) : isServerConnected === false ? (
            <View style={styles.emptyCard}>
              <View style={[styles.emptyIconBg, { backgroundColor: COLORS.dangerLight }]}>
                <Ionicons name="cloud-offline-outline" size={32} color={COLORS.danger} />
              </View>
              <Text style={styles.emptyTitle}>Server unreachable</Text>
              <Text style={styles.emptySubtitle}>
                {serverError || 'Unable to reach the Lavino backend. Check your connection and try again.'}
              </Text>
              <PressableScale
                style={[styles.emptyPrimaryBtn, { backgroundColor: COLORS.danger }]}
                onPress={checkServerConnection}
                disabled={isCheckingConnection}
                haptic="light"
              >
                <Ionicons name="refresh" size={16} color={COLORS.textWhite} />
                <Text style={styles.emptyPrimaryBtnText}>
                  {isCheckingConnection ? 'Connecting...' : 'Retry connection'}
                </Text>
              </PressableScale>
            </View>
          ) : (
            <View style={styles.emptyCard}>
              <View style={styles.emptyIconBg}>
                <Ionicons name="receipt-outline" size={32} color={COLORS.primaryDark} />
              </View>
              <Text style={styles.emptyTitle}>
                {activeFilterCount > 0 || searchQuery.trim() ? 'No matching orders' : 'No active orders yet'}
              </Text>
              <Text style={styles.emptySubtitle}>
                {activeFilterCount > 0 || searchQuery.trim()
                  ? 'Clear the search or status filter to see all active orders.'
                  : 'Customer pickup orders from the web menu will appear here automatically.'}
              </Text>
              <View style={styles.emptyActionsRow}>
                {(activeFilterCount > 0 || searchQuery.trim().length > 0) && (
                  <PressableScale
                    style={styles.emptySecondaryBtn}
                    onPress={resetAllFilters}
                    haptic="selection"
                  >
                    <Text style={styles.emptySecondaryBtnText}>Reset filters</Text>
                  </PressableScale>
                )}
                <PressableScale
                  style={styles.emptyPrimaryBtn}
                  onPress={openNewOrderModal}
                  haptic="light"
                >
                  <Ionicons name="add-circle" size={17} color={COLORS.textWhite} />
                  <Text style={styles.emptyPrimaryBtnText}>Create order</Text>
                </PressableScale>
              </View>
            </View>
          )
        }
          />
        </ListFrame>
      </View>

      {/* Reanimated Draggable Liquid Glass Filter Sheet */}
      <LiquidFilterSheet
        visible={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        title="Filter orders"
        subtitle="Shop, kitchen stage and payment"
        maxHeightRatio={0.68}
        headerRight={
          draftShop !== shop || draftStatus !== 'all' || draftPayment !== 'all' ? (
            <PressableScale
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setDraftStatus('all');
                setDraftPayment('all');
                setDraftShop(shop);
              }}
              haptic="selection"
              style={styles.sheetResetBtn}
            >
              <Text style={styles.sheetResetText}>Reset</Text>
            </PressableScale>
          ) : null
        }
        footer={
          <PressableScale
            onPress={applyFilterSheet}
            haptic="light"
            style={styles.sheetApplyBtn}
            accessibilityLabel="Apply filters"
          >
            <Text style={styles.sheetApplyText}>Apply filters</Text>
          </PressableScale>
        }
      >
        <View style={styles.sheetSection}>
          <Text style={styles.sheetSectionLabel}>Show orders from</Text>
          <ShopSelector includeAll value={draftShop} onChange={setDraftShop} />
          <Text style={styles.sheetSectionLabel}>Order status</Text>
          <View style={styles.sheetChipsGrid}>
            {FILTER_TABS.map((tab) => {
              const selected = draftStatus === tab.key;
              return (
                <PressableScale
                  key={tab.key}
                  onPress={() => setDraftStatus(tab.key)}
                  haptic="selection"
                  style={[styles.sheetChip, selected && styles.sheetChipActive]}
                >
                  <Text style={[styles.sheetChipText, selected && styles.sheetChipTextActive]}>
                    {tab.label}
                  </Text>
                </PressableScale>
              );
            })}
          </View>
        </View>

        <View style={styles.sheetSection}>
          <Text style={styles.sheetSectionLabel}>Payment status</Text>
          <View style={styles.sheetChipsGrid}>
            {[
              { key: 'all', label: 'All' },
              { key: 'unpaid', label: 'Unpaid' },
              { key: 'partial', label: 'Advance' },
              { key: 'paid', label: 'Paid' },
              { key: 'refund', label: 'Refund' },
            ].map(({ key, label }) => {
              const selected = draftPayment === key;
              return <PressableScale key={key} onPress={() => setDraftPayment(key)}
                style={[styles.sheetChip, selected && styles.sheetChipActive]}>
                <Text style={[styles.sheetChipText, selected && styles.sheetChipTextActive]}>{label}</Text>
              </PressableScale>;
            })}
          </View>
        </View>
      </LiquidFilterSheet>

      <OrderDetailModal
        order={orders.find((order) => order._id === selectedOrder?._id) || selectedOrder}
        visible={Boolean(selectedOrder)}
        onClose={() => {
          setSelectedOrder(null);
          if (openId) navigation.setParams({ orderId: undefined });
        }}
        onEdit={openEditOrderModal}
      />

      <CreateOrderModal
        visible={isCreateModalOpen}
        editingOrder={editingOrder}
        onClose={() => {
          setIsCreateModalOpen(false);
          setEditingOrder(null);
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  bodyFrame: {
    flex: 1,
  },
  topControls: {
    zIndex: 20,
    backgroundColor: 'transparent',
  },
  listFrame: {
    flex: 1,
    overflow: 'hidden',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 4,
    paddingBottom: 6,
    gap: 8,
  },
  searchGlass: {
    flex: 1,
  },
  searchBar: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    ...TYPE.subhead,
    color: COLORS.textPrimary,
  },
  filterGlassBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  filterGlassBtnActive: {
    backgroundColor: 'rgba(62, 15, 141, 0.08)',
  },
  filterBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  filterBadgeText: {
    ...TYPE.tabular,
    fontSize: 9,
    fontWeight: '800',
    color: COLORS.textWhite,
  },
  newOrderBtn: {
    height: 44,
    paddingHorizontal: 15,
    borderRadius: 22,
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    ...SHADOWS.sm,
  },
  newOrderBtnText: {
    ...TYPE.subhead,
    fontWeight: '700',
    color: COLORS.textWhite,
  },
  listContent: {
    paddingHorizontal: 14,
    paddingTop: 8,
  },
  filterHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  dateDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 2,
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  dateDividerSpaced: {
    marginTop: 10,
  },
  dateDividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: COLORS.border,
  },
  dateDividerLineOverdue: {
    backgroundColor: COLORS.dangerBorder,
  },
  dateDividerText: {
    ...TYPE.caption,
    fontWeight: '700',
    color: COLORS.textSecondary,
    ...TYPE.tabular,
  },
  dateDividerTextOverdue: {
    color: COLORS.danger,
  },
  largeCount: {
    ...TYPE.footnote,
    color: COLORS.textSecondary,
    ...TYPE.tabular,
  },
  activeFilterNote: {
    ...TYPE.caption,
    color: COLORS.primary,
    textTransform: 'capitalize',
  },
  loadingWrap: {
    gap: 12,
  },
  skeletonCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    gap: 12,
  },
  skeletonTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  skeletonPillSm: {
    width: 64,
    height: 24,
    borderRadius: 12,
    backgroundColor: COLORS.surfaceAlt,
  },
  skeletonPillMd: {
    width: 110,
    height: 24,
    borderRadius: 12,
    backgroundColor: COLORS.surfaceAlt,
  },
  skeletonLineWide: {
    width: '65%',
    height: 16,
    borderRadius: 8,
    backgroundColor: COLORS.surfaceAlt,
  },
  skeletonBox: {
    height: 54,
    borderRadius: 14,
    backgroundColor: COLORS.surfaceAlt,
  },
  skeletonFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  skeletonPrice: {
    width: 72,
    height: 22,
    borderRadius: 8,
    backgroundColor: COLORS.surfaceAlt,
  },
  skeletonBtn: {
    width: 112,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.surfaceAlt,
  },
  loadingFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 6,
  },
  loadingLabel: {
    ...TYPE.footnote,
    color: COLORS.textSecondary,
  },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 24,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    marginTop: 12,
    ...SHADOWS.sm,
  },
  emptyIconBg: {
    width: 68,
    height: 68,
    borderRadius: 22,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    ...TYPE.title3,
    color: COLORS.textPrimary,
    marginBottom: 6,
  },
  emptySubtitle: {
    ...TYPE.subhead,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginBottom: 18,
  },
  emptyActionsRow: {
    flexDirection: 'row',
    gap: 10,
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  emptyPrimaryBtn: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 22,
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  emptyPrimaryBtnText: {
    ...TYPE.subhead,
    fontWeight: '700',
    color: COLORS.textWhite,
  },
  emptySecondaryBtn: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 22,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    justifyContent: 'center',
  },
  emptySecondaryBtnText: {
    ...TYPE.subhead,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  sheetResetBtn: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 17,
    backgroundColor: COLORS.surfaceAlt,
    justifyContent: 'center',
  },
  sheetResetText: {
    ...TYPE.caption,
    color: COLORS.primaryDark,
  },
  sheetSection: {
    marginBottom: 18,
  },
  sheetSectionLabel: {
    ...TYPE.footnote,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 10,
  },
  sheetChipsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  sheetChip: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 22,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    justifyContent: 'center',
  },
  sheetChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  sheetChipText: {
    ...TYPE.subhead,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  sheetChipTextActive: {
    color: COLORS.textWhite,
  },
  sheetApplyBtn: {
    minHeight: 48,
    borderRadius: 24,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetApplyText: {
    ...TYPE.headline,
    color: COLORS.textWhite,
  },
});
