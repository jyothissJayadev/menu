// src/components/OrderCard.jsx
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, SHADOWS, TYPE } from '../theme/colors';
import { StatusBadge } from './StatusBadge';
import { useApp } from '../context/AppContext';
import { PressableScale } from './PressableScale';

/**
 * High-contrast solid elevated OrderCard (no BlurView inside scrolling rows
 * so 60/120fps scrolling remains locked).
 */
export const OrderCard = ({ order, onPress }) => {
  const { updateOrderStatus, cancelOrder, lastSync } = useApp();

  const getElapsedTime = (isoString) => {
    const diffMs = lastSync - new Date(isoString).getTime();
    const diffMins = Math.max(0, Math.floor(diffMs / 60000));
    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    const hours = Math.floor(diffMins / 60);
    return `${hours}h ago`;
  };

  return (
    <View style={styles.card}>
      <PressableScale
        onPress={onPress}
        haptic={false}
        scaleTo={0.985}
        accessibilityLabel={`Order number ${order.orderNumber || '101'} for ${order.customerName || order.name || 'Customer'}`}
      >
        {/* Top Header */}
        <View style={styles.cardHeader}>
          <Text style={styles.orderBadgeText}>
            #{order.orderNumber || order.orderNo?.replace('ORD-', '') || '101'}
          </Text>

          <View style={styles.headerRight}>
            <View style={styles.tablePill}>
              <Ionicons name="calendar-outline" size={12} color={COLORS.primaryDark} />
              <Text style={styles.tablePillText} numberOfLines={1}>
                {order.date
                  ? `${order.date}${order.time ? ` · ${order.time}` : ''}`
                  : order.table || 'Today'}
              </Text>
            </View>
            <StatusBadge status={order.status} size="small" />
          </View>
        </View>

        {/* Customer Info & Elapsed Time */}
        <View style={styles.customerRow}>
          <Ionicons name="person-circle-outline" size={16} color={COLORS.textSecondary} />
          <Text style={styles.customerName} numberOfLines={1}>
            {order.customerName || order.name || 'Customer'}
          </Text>
          <Text style={styles.customerPhone} numberOfLines={1}>
            {order.phone}
          </Text>
          <View style={{ flex: 1 }} />
          <View style={styles.timeWrapper}>
            <Ionicons name="time-outline" size={12} color={COLORS.textLight} />
            <Text style={styles.timeText}>{getElapsedTime(order.startTime)}</Text>
          </View>
        </View>

        {/* Items Preview */}
        <View style={styles.itemsContainer}>
          {order.items.map((item, idx) => (
            <View key={idx} style={styles.itemRow}>
              <Text style={styles.itemQty}>{item.qty}×</Text>
              <View style={styles.itemNameWrap}>
                <Text style={styles.itemName} numberOfLines={1}>
                  {item.name}
                </Text>
                {item.variant ? (
                  <View style={styles.variantBadge}>
                    <Text style={styles.variantBadgeText}>{item.variant}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.itemPrice}>₹{item.price * item.qty}</Text>
            </View>
          ))}
        </View>

        {/* Special Message/Note snippet if present */}
        {order.notes ? (
          <View style={styles.notesBanner}>
            <Ionicons name="sparkles" size={13} color={COLORS.accent} />
            <Text style={styles.notesText} numberOfLines={1}>
              {order.notes}
            </Text>
          </View>
        ) : null}
      </PressableScale>

      {/* Card Footer */}
      <View style={styles.cardFooter}>
        <View>
          <Text style={styles.totalLabel}>Total</Text>
          <Text style={styles.totalValue}>₹{order.total}</Text>
        </View>

        <View style={styles.buttonsGroup}>
          {order.status === 'pending' && (
            <>
              <PressableScale
                style={styles.btnReject}
                haptic="light"
                onPress={() => cancelOrder(order._id)}
                accessibilityLabel="Reject order"
              >
                <Ionicons name="close" size={15} color={COLORS.danger} />
                <Text style={styles.btnRejectText}>Reject</Text>
              </PressableScale>

              <PressableScale
                style={styles.btnCooking}
                haptic="light"
                onPress={() => updateOrderStatus(order._id, 'cooking')}
                accessibilityLabel="Start cooking order"
              >
                <Ionicons name="flame" size={15} color={COLORS.textWhite} />
                <Text style={styles.btnActionText}>Start cooking</Text>
              </PressableScale>
            </>
          )}

          {order.status === 'cooking' && (
            <PressableScale
              style={styles.btnReady}
              haptic="light"
              onPress={() => updateOrderStatus(order._id, order.pendingQty ? 'cooking' : 'ready')}
              accessibilityLabel={order.pendingQty ? 'Start remaining' : 'Mark order ready'}
            >
              <Ionicons name="checkmark-done" size={16} color={COLORS.textWhite} />
              <Text style={styles.btnActionText}>{order.pendingQty ? 'Start remaining' : 'Mark ready'}</Text>
            </PressableScale>
          )}

          {order.status === 'ready' && (
            <PressableScale
              style={styles.btnDeliver}
              haptic="light"
              onPress={() => updateOrderStatus(order._id, 'delivered')}
              accessibilityLabel="Mark order delivered"
            >
              <Ionicons name="bag-check" size={16} color={COLORS.textWhite} />
              <Text style={styles.btnActionText}>Delivered</Text>
            </PressableScale>
          )}

          {order.status === 'delivered' && (
            <View style={styles.fulfilledBadge}>
              <Ionicons name="checkmark-circle" size={14} color={COLORS.success} />
              <Text style={styles.fulfilledText}>Fulfilled</Text>
            </View>
          )}

          {order.status === 'cancelled' && (
            <View style={styles.cancelledBadge}>
              <Ionicons name="close-circle" size={14} color={COLORS.danger} />
              <Text style={styles.cancelledText}>Cancelled</Text>
            </View>
          )}
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    ...SHADOWS.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    gap: 8,
  },
  orderBadgeText: {
    fontFamily: FONTS.display,
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.textPrimary,
    ...TYPE.tabular,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  tablePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    paddingVertical: 4,
    paddingHorizontal: 9,
    borderRadius: 12,
    gap: 4,
    maxWidth: 150,
  },
  tablePillText: {
    ...TYPE.caption,
    fontSize: 11,
    color: COLORS.primaryDark,
    ...TYPE.tabular,
  },
  customerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    gap: 6,
  },
  customerName: {
    ...TYPE.subhead,
    fontWeight: '600',
    color: COLORS.textPrimary,
    maxWidth: 135,
  },
  customerPhone: {
    ...TYPE.caption,
    fontWeight: '500',
    color: COLORS.textSecondary,
    ...TYPE.tabular,
  },
  timeWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  timeText: {
    ...TYPE.caption,
    fontWeight: '500',
    color: COLORS.textLight,
    ...TYPE.tabular,
  },
  itemsContainer: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 6,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  itemQty: {
    ...TYPE.footnote,
    fontWeight: '800',
    color: COLORS.primaryDark,
    minWidth: 24,
    ...TYPE.tabular,
  },
  itemNameWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  itemName: {
    ...TYPE.footnote,
    fontWeight: '600',
    color: COLORS.textPrimary,
    flexShrink: 1,
  },
  variantBadge: {
    backgroundColor: COLORS.surface,
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  variantBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  itemPrice: {
    ...TYPE.footnote,
    fontWeight: '700',
    color: COLORS.textSecondary,
    ...TYPE.tabular,
  },
  notesBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.primarySoft,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginTop: 10,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
  },
  notesText: {
    ...TYPE.caption,
    fontWeight: '500',
    color: COLORS.primaryDark,
    flex: 1,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
    gap: 10,
  },
  totalLabel: {
    ...TYPE.caption,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  totalValue: {
    ...TYPE.title3,
    fontWeight: '700',
    color: COLORS.primaryDark,
    ...TYPE.tabular,
  },
  buttonsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  btnReject: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 22,
    backgroundColor: COLORS.dangerLight,
    borderWidth: 1,
    borderColor: COLORS.dangerBorder,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  btnRejectText: {
    ...TYPE.footnote,
    fontWeight: '700',
    color: COLORS.danger,
  },
  btnCooking: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 22,
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  btnReady: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 22,
    backgroundColor: COLORS.success,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  btnDeliver: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 22,
    backgroundColor: COLORS.primaryDark,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  btnActionText: {
    ...TYPE.footnote,
    fontWeight: '700',
    color: COLORS.textWhite,
  },
  fulfilledBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: COLORS.successLight,
  },
  fulfilledText: {
    ...TYPE.caption,
    color: COLORS.success,
  },
  cancelledBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: COLORS.dangerLight,
  },
  cancelledText: {
    ...TYPE.caption,
    color: COLORS.danger,
  },
});
