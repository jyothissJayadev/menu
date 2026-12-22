import { hasFullWorkspace } from '../staffAccess';
import { ShopSelector } from '../components/ChillerControls';
import { inShop, orderShopName, matchesOrderReference, orderReference } from '../productionBoard';
import { PaymentLabel } from '../components/Billing';
// src/screens/HistoryScreen.jsx
import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SectionList,
  FlatList,
  TextInput,
  TouchableOpacity,
  Linking,
  Alert,
  Platform,
  SafeAreaView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BlurTargetView } from 'expo-blur';
import { COLORS, FONTS, SHADOWS } from '../theme/colors';
import { useApp } from '../context/AppContext';
import { useScreenBlurTarget } from '../context/BlurTargetContext';
import { Header } from '../components/Header';
import { StatusBadge } from '../components/StatusBadge';
import { OrderDetailModal } from '../components/OrderDetailModal';

export const HistoryScreen = ({ embedded = false }) => {
  const [scope, setScope] = useState('all');
  const { orders, customers, currentUser } = useApp();
  const showCustomers = hasFullWorkspace(currentUser?.role);
  const blurTargetRef = useScreenBlurTarget(!embedded);
  const TargetWrap = embedded ? View : BlurTargetView;
  const targetWrapProps = embedded ? {} : { ref: blurTargetRef };
  const [segment, setActiveSegment] = useState('orders');
  const activeSegment = showCustomers ? segment : 'orders'; // 'orders' | 'customers'
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [statusSubFilter, setStatusSubFilter] = useState('all'); // 'all', 'delivered', 'cancelled'

  // Filtered past orders
  const filteredPastOrders = useMemo(() => {
    return orders.filter((order) => {
      if (!inShop(order, scope)) return false;
      if (!['delivered', 'cancelled'].includes(order.status)) return false;
      // Status filter
      if (statusSubFilter === 'Due' && !order.balanceDue) return false;
      if (statusSubFilter === 'delivered' && order.status !== 'delivered') return false;
      if (statusSubFilter === 'cancelled' && order.status !== 'cancelled') return false;

      // Search filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          matchesOrderReference(order, q) ||
          (order.customerName || order.name || '').toLowerCase().includes(q) ||
          (order.phone || '').includes(q) ||
          (order.additionalPhone || '').includes(q)
        );
      }
      return true;
    }).sort((a, b) => Date.parse(b.updatedAt || b.startTime) - Date.parse(a.updatedAt || a.startTime));
  }, [orders, scope, statusSubFilter, searchQuery]);

  // Group orders strictly by date for section separation
  const dateSectionedOrders = useMemo(() => {
    const groupsMap = {};

    filteredPastOrders.forEach((order) => {
      const orderDateObj = new Date(order.updatedAt || order.startTime);
      const today = new Date();
      const yesterday = new Date();
      yesterday.setDate(today.getDate() - 1);

      const isToday =
        orderDateObj.getFullYear() === today.getFullYear() &&
        orderDateObj.getMonth() === today.getMonth() &&
        orderDateObj.getDate() === today.getDate();

      const isYesterday =
        orderDateObj.getFullYear() === yesterday.getFullYear() &&
        orderDateObj.getMonth() === yesterday.getMonth() &&
        orderDateObj.getDate() === yesterday.getDate();

      let headerTitle;
      const formattedDatePart = orderDateObj.toLocaleDateString([], {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });

      if (isToday) {
        headerTitle = `Today • ${formattedDatePart}`;
      } else if (isYesterday) {
        headerTitle = `Yesterday • ${formattedDatePart}`;
      } else {
        const weekday = orderDateObj.toLocaleDateString([], { weekday: 'short' });
        headerTitle = `${weekday} • ${formattedDatePart}`;
      }

      if (!groupsMap[headerTitle]) {
        groupsMap[headerTitle] = {
          title: headerTitle,
          data: [],
          totalRevenue: 0,
        };
      }

      groupsMap[headerTitle].data.push(order);
      if (order.status !== 'cancelled') groupsMap[headerTitle].totalRevenue += order.total || 0;
    });

    return Object.values(groupsMap);
  }, [filteredPastOrders]);

  // Customers filtered
  const filteredCustomers = useMemo(() => {
    if (!searchQuery.trim()) return customers;
    const q = searchQuery.toLowerCase();
    return customers.filter(
      (c) => c.name.toLowerCase().includes(q) || c.phone.includes(q)
    );
  }, [customers, searchQuery]);

  const handleCall = (phone) => {
    if (phone) {
      Linking.openURL(`tel:${phone}`).catch(() => {
        if (Platform.OS === 'web') {
          window.alert(`Customer phone: ${phone}`);
        } else {
          Alert.alert('Phone Number', phone);
        }
      });
    }
  };

  const Wrapper = embedded ? View : SafeAreaView;

  return (
    <Wrapper style={[styles.safeArea, embedded && styles.safeAreaEmbedded]}>
      {!embedded && <Header />}

      <TargetWrap {...targetWrapProps} style={{ flex: 1 }}>

      {/* Segmented Controller */}
      {showCustomers && <View style={styles.segmentContainer}>
        <TouchableOpacity
          style={[styles.segmentBtn, activeSegment === 'orders' && styles.segmentBtnActive]}
          onPress={() => setActiveSegment('orders')}
          activeOpacity={0.8}
        >
          <Ionicons
            name="archive-outline"
            size={16}
            color={activeSegment === 'orders' ? COLORS.primaryDark : COLORS.textSecondary}
          />
          <Text
            style={[styles.segmentText, activeSegment === 'orders' && styles.segmentTextActive]}
          >
            Past Orders ({orders.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.segmentBtn, activeSegment === 'customers' && styles.segmentBtnActive]}
          onPress={() => setActiveSegment('customers')}
          activeOpacity={0.8}
        >
          <Ionicons
            name="people-outline"
            size={16}
            color={activeSegment === 'customers' ? COLORS.primaryDark : COLORS.textSecondary}
          />
          <Text
            style={[styles.segmentText, activeSegment === 'customers' && styles.segmentTextActive]}
          >
            Customers ({customers.length})
          </Text>
        </TouchableOpacity>
      </View>}

      {/* Search Input */}
      <View style={styles.searchSection}>
        <View style={styles.searchBar}>
          <Ionicons name="search" size={16} color={COLORS.textLight} />
          <TextInput
            style={styles.searchInput}
            placeholder={
              activeSegment === 'orders'
                ? 'Search past order #, customer, phone...'
                : 'Search customer directory by name or phone...'
            }
            placeholderTextColor={COLORS.textLight}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={16} color={COLORS.textLight} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {activeSegment === 'orders' && <ShopSelector includeAll value={scope} onChange={setScope} />}

      {/* ORDERS ARCHIVE TAB: SEPARATED BY DATE */}
      {activeSegment === 'orders' ? (
        <>
          {/* Subfilter pills */}
          <View style={styles.filterPillsRow}>
            {['all', 'delivered', 'cancelled', 'Due'].map((st) => (
              <TouchableOpacity
                key={st}
                style={[
                  styles.filterPill,
                  statusSubFilter === st && styles.filterPillActive,
                ]}
                onPress={() => setStatusSubFilter(st)}
              >
                <Text
                  style={[
                    styles.filterPillText,
                    statusSubFilter === st && styles.filterPillTextActive,
                  ]}
                >
                  {st === 'all' ? 'All' : COLORS.status[st]?.label || st}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <SectionList
            sections={dateSectionedOrders}
            keyExtractor={(item) => item._id}
            contentContainerStyle={styles.listContent}
            stickySectionHeadersEnabled={false}
            renderSectionHeader={({ section }) => (
              <View style={styles.dateHeaderContainer}>
                <View style={styles.dateHeaderLeft}>
                  <View style={styles.calendarIconBadge}>
                    <Ionicons name="calendar" size={13} color={COLORS.primaryDark} />
                  </View>
                  <Text style={styles.dateHeaderTitle}>{section.title}</Text>
                </View>
                <View style={styles.dateHeaderSummary}>
                  <Text style={styles.dateHeaderSummaryText}>
                    {section.data.length} {section.data.length === 1 ? 'order' : 'orders'} • ₹{section.totalRevenue}
                  </Text>
                </View>
              </View>
            )}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={styles.historyCard}
                activeOpacity={0.85}
                onPress={() => setSelectedOrder(item)}
              >
                <View style={styles.cardHeader}>
                  <View>
                    <View style={styles.orderIdentRow}>
                      <Text style={styles.dailyBadgeText}>
                        {orderReference(item)} · {orderShopName(item)}
                      </Text>
                    </View>
                    <Text style={styles.dateText}>
                      {new Date(item.startTime).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </Text>
                  </View>
                  <StatusBadge status={item.status} size="small" />
                </View>

                <View style={styles.customerBrief}>
                  <Ionicons name="person" size={14} color={COLORS.textSecondary} />
                  <Text style={styles.customerName}>{item.customerName || item.name || 'Valued Customer'}</Text>
                  <Text style={styles.bullet}>•</Text>
                  <Text style={styles.tableText}>{item.table || 'Takeaway'}</Text>
                </View>

                {/* Items summary */}
                <Text style={styles.itemsSummary} numberOfLines={1}>
                  {item.items.map((i) => `${i.qty}x ${i.name}`).join(', ')}
                </Text>

                <View style={styles.cardFooter}>
                  <View><Text style={styles.amountText}>₹{item.total}</Text><PaymentLabel order={item} /></View>
                  <View style={styles.viewDetailsRow}>
                    <Text style={styles.viewDetailsText}>View Receipt</Text>
                    <Ionicons name="chevron-forward" size={14} color={COLORS.primary} />
                  </View>
                </View>
              </TouchableOpacity>
            )}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Ionicons name="file-tray-outline" size={44} color={COLORS.textLight} />
                <Text style={styles.emptyTitle}>No Past Orders</Text>
                <Text style={styles.emptySubtitle}>No past orders match your search criteria.</Text>
              </View>
            }
          />
        </>
      ) : (
        /* CUSTOMERS DIRECTORY TAB */
        <FlatList
          data={filteredCustomers}
          keyExtractor={(item) => item._id || item.phone}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => {
            const ordersCount = item.ordersCount ?? item.totalOrders ?? 0;
            const totalSpent = item.totalSpent ?? item.totalSpend ?? 0;
            const lastOrderLabel = item.lastOrderDate
              ? new Date(item.lastOrderDate).toLocaleDateString([], { day: 'numeric', month: 'short' })
              : '—';

            return (
              <View style={styles.customerCard}>
                <View style={styles.customerCardTop}>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{item.name.charAt(0)}</Text>
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={styles.custName}>{item.name}</Text>
                    <Text style={styles.custPhone}>{item.phone}</Text>
                  </View>
                  <TouchableOpacity
                    style={styles.callIconBtn}
                    onPress={() => handleCall(item.phone)}
                  >
                    <Ionicons name="call" size={16} color={COLORS.textWhite} />
                  </TouchableOpacity>
                </View>

                <View style={styles.customerStatsRow}>
                  <View style={styles.custStatItem}>
                    <Text style={styles.custStatLabel}>Orders</Text>
                    <Text style={styles.custStatValue}>{ordersCount}</Text>
                  </View>
                  <View style={styles.custStatDivider} />
                  <View style={styles.custStatItem}>
                    <Text style={styles.custStatLabel}>Total Spent</Text>
                    <Text style={styles.custStatValue}>₹{Number(totalSpent).toLocaleString()}</Text>
                  </View>
                  <View style={styles.custStatDivider} />
                  <View style={styles.custStatItem}>
                    <Text style={styles.custStatLabel}>Last Order</Text>
                    <Text style={styles.custStatValueSmall}>{lastOrderLabel}</Text>
                  </View>
                </View>

                {item.favoriteItem && (
                  <View style={styles.favoriteBadge}>
                    <Ionicons name="heart" size={12} color={COLORS.rose} />
                    <Text style={styles.favoriteText}>
                      Favorite: <Text style={{ fontWeight: '700' }}>{item.favoriteItem}</Text>
                    </Text>
                  </View>
                )}
              </View>
            );
          }}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Ionicons name="people-outline" size={44} color={COLORS.textLight} />
              <Text style={styles.emptyTitle}>No Customers Found</Text>
              <Text style={styles.emptySubtitle}>No customer profiles match your search.</Text>
            </View>
          }
        />
      )}

      {/* Order Detail Modal */}
      <OrderDetailModal
        order={orders.find((order) => order._id === selectedOrder?._id) || selectedOrder}
        visible={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
        receipt
      />
      </TargetWrap>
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
  segmentContainer: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceAlt,
    marginHorizontal: 16,
    marginTop: 10,
    marginBottom: 6,
    borderRadius: 12,
    padding: 4,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 10,
    gap: 6,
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
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  searchSection: {
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    gap: 8,
    ...SHADOWS.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  filterPillsRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 6,
    gap: 8,
  },
  filterPill: {
    backgroundColor: COLORS.surface,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  filterPillActive: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.primary,
  },
  filterPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  filterPillTextActive: {
    color: COLORS.primaryDark,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 112,
  },
  dateHeaderContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 16,
    paddingBottom: 8,
    marginBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  dateHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  calendarIconBadge: {
    width: 22,
    height: 22,
    borderRadius: 6,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateHeaderTitle: {
    fontFamily: FONTS.display,
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
    letterSpacing: -0.1,
  },
  dateHeaderSummary: {
    backgroundColor: COLORS.surfaceAlt,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  dateHeaderSummaryText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  historyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    ...SHADOWS.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  orderIdentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  dailyBadgeText: {
    fontFamily: FONTS.display,
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.textPrimary,
    letterSpacing: -0.2,
  },
  dateText: {
    fontSize: 11,
    color: COLORS.textLight,
    marginTop: 1,
  },
  customerBrief: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 6,
  },
  customerName: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  bullet: {
    fontSize: 10,
    color: COLORS.textLight,
  },
  tableText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primaryDark,
  },
  itemsSummary: {
    fontSize: 12,
    color: COLORS.textPrimary,
    marginBottom: 8,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    paddingTop: 8,
  },
  amountText: {
    fontFamily: FONTS.display,
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.primaryDark,
    fontVariant: ['tabular-nums'],
  },
  viewDetailsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  viewDetailsText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  customerCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    ...SHADOWS.sm,
  },
  customerCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  custName: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  custPhone: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  callIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  customerStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  custStatItem: {
    flex: 1,
    alignItems: 'center',
  },
  custStatDivider: {
    width: 1,
    height: 24,
    backgroundColor: COLORS.border,
  },
  custStatLabel: {
    fontSize: 10,
    color: COLORS.textLight,
    textTransform: 'uppercase',
    fontWeight: '600',
  },
  custStatValue: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginTop: 2,
  },
  custStatValueSmall: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginTop: 2,
  },
  favoriteBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
    gap: 6,
    backgroundColor: COLORS.roseLight,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 6,
    alignSelf: 'flex-start',
  },
  favoriteText: {
    fontSize: 11,
    color: COLORS.roseText,
  },
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 48,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginTop: 10,
  },
  emptySubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 4,
  },
});
