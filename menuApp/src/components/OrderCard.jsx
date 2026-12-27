import { deliveryControl } from '../staffAccess';
import { PaymentLabel, OrderPaymentSheet } from './Billing';
import { orderShopName, orderReference, immediateToday, pickupAt, remaining } from '../productionBoard';
import { KitchenLink } from './KitchenLink';
// src/components/OrderCard.jsx
import React, { useCallback, useEffect, useRef } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, SHADOWS, TYPE } from '../theme/colors';
import { StatusBadge } from './StatusBadge';
import { useApp } from '../context/AppContext';
import { PressableScale } from './PressableScale';
import { DeliverySlider } from './DeliverySlider';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const EXIT_DURATION = 260;

/**
 * High-contrast solid elevated OrderCard (no BlurView inside scrolling rows
 * so 60/120fps scrolling remains locked).
 */
export const OrderCard = ({ order, overdue, onPress }) => {
  const [collecting, setCollecting] = React.useState(false);
  const { updateOrderStatus, lastSync, currentUser } = useApp();
  const reducedMotion = useReducedMotion();

  const exitProgress = useSharedValue(0);
  const cardWidth = useSharedValue(360);
  const mountedRef = useRef(true);
  const exitTimerRef = useRef(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
    };
  }, []);

  const animatedCardStyle = useAnimatedStyle(() => {
    const p = exitProgress.get();
    if (reducedMotion) {
      return { opacity: 1 - p };
    }
    return {
      opacity: interpolate(p, [0, 0.85, 1], [1, 0.2, 0]),
      transform: [
        { translateX: p * cardWidth.get() * 0.9 },
        { scale: interpolate(p, [0, 1], [1, 0.96]) },
      ],
    };
  });

  const playExit = useCallback(() => {
    const duration = reducedMotion ? 140 : EXIT_DURATION;
    exitProgress.set(
      withTiming(1, {
        duration,
        easing: EASE_OUT,
        reduceMotion: ReduceMotion.System,
      })
    );
    return new Promise((resolve) => {
      exitTimerRef.current = setTimeout(() => {
        exitTimerRef.current = null;
        resolve();
      }, duration);
    });
  }, [exitProgress, reducedMotion]);

  const revertExit = useCallback(() => {
    if (!mountedRef.current) return;
    if (reducedMotion) {
      exitProgress.set(0);
      return;
    }
    exitProgress.set(
      withSpring(0, {
        duration: 300,
        dampingRatio: 0.8,
        reduceMotion: ReduceMotion.System,
      })
    );
  }, [exitProgress, reducedMotion]);

  const handleDeliverConfirm = useCallback(async () => {
    if (order.balanceDue) {
      setCollecting(true);
      return;
    }
    await playExit();
    try {
      const saved = await updateOrderStatus(order._id, 'delivered');
      if (!saved) revertExit();
    } catch (err) {
      revertExit();
      throw err;
    }
  }, [order._id, order.balanceDue, playExit, revertExit, updateOrderStatus]);

  const pickup = pickupAt(order);
  const minutes = immediateToday(order, lastSync) ? 0 : (pickup - lastSync) / 60000;
  const delivery = deliveryControl(currentUser?.role, order.status);
  const isReady = order.status === 'ready';

  return (
    <Animated.View
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0) cardWidth.set(w);
      }}
      style={[styles.card, isReady && styles.cardReady, overdue && styles.cardOverdue, animatedCardStyle]}
    >
      {overdue && (
        <View style={styles.delayBadge} pointerEvents="none">
          <Ionicons name="alert-circle" size={12} color={COLORS.textWhite} />
          <Text style={styles.delayText}>Delayed · {remaining(pickup, lastSync)}</Text>
        </View>
      )}
      <PressableScale
        onPress={onPress}
        haptic={false}
        scaleTo={0.985}
        accessibilityLabel={`Order number ${orderReference(order)} for ${order.customerName || order.name || 'Customer'}${overdue ? ', Delayed' : ''}`}
      >
        {/* Top Header */}
        <View style={styles.cardHeader}>
          <Text style={styles.orderBadgeText}>
            {orderReference(order)} <Text style={{ color: order.location === 'new' ? COLORS.success : COLORS.primaryDark, fontSize: 12 }}>{orderShopName(order)}</Text>
          </Text>

          <View style={styles.headerRight}>
            <View style={[styles.tablePill, isReady && styles.tablePillReady]}>
              <Ionicons name="calendar-outline" size={11} color={COLORS.primaryDark} />
              <Text style={styles.tablePillText} numberOfLines={1}>
                {order.time && order.time !== 'ASAP' ? order.time : order.pickupType === 'direct' ? 'Takeaway' : 'ASAP'}
              </Text>
            </View>
            <StatusBadge
              status={order.status}
              size="small"
              style={isReady && styles.statusBadgeReady}
            />
          </View>
        </View>

        {/* Customer Info & Elapsed Time */}
        <View style={styles.customerRow}>
          <Ionicons name="person-circle-outline" size={15} color={COLORS.textSecondary} />
          <Text style={styles.customerName} numberOfLines={1}>
            {order.customerName || order.name || 'Customer'}
          </Text>
          <Text style={styles.customerPhone} numberOfLines={1}>
            {[order.phone, order.additionalPhone].filter(Boolean).join(' · ') || 'No phone'}
          </Text>
          <View style={{ flex: 1 }} />
          {!overdue && (
            <View style={styles.timeWrapper}>
              <Ionicons name="time-outline" size={11} color={COLORS.textLight} />
              <Text style={[styles.timeText, { color: minutes < 0 ? COLORS.danger : minutes < 60 ? COLORS.warning : COLORS.success }]}>
                {immediateToday(order, lastSync) ? 'Due now' : remaining(pickup, lastSync)}
              </Text>
            </View>
          )}
        </View>

        {/* Items Preview */}
        <View style={[styles.itemsContainer, isReady && styles.itemsContainerReady]}>
          {order.items.map((item, idx) => (
            <View key={idx} style={styles.itemRow}>
              <Text style={styles.itemQty}>{item.qty}×</Text>
              <View style={styles.itemNameWrap}>
                <Text style={styles.itemName} numberOfLines={1}>
                  {item.name}
                </Text>
                {item.variant ? (
                  <View style={[styles.variantBadge, isReady && styles.variantBadgeReady]}>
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
            <Text style={styles.notesText} numberOfLines={1}>
              <Text style={styles.notesLabel}>Writing: </Text>
              <Text style={styles.notesValue}>{order.notes}</Text>
            </Text>
          </View>
        ) : null}
      </PressableScale>

      {collecting && <OrderPaymentSheet kind="deliver" order={order} close={() => setCollecting(false)} />}
      {/* Card Footer */}
      <View style={[styles.cardFooter, isReady && styles.cardFooterReady,
        delivery && currentUser?.role === 'staff' && { flexDirection: 'column', alignItems: 'stretch' }]}>
        <View style={styles.totalBlock}>
          <Text style={styles.totalValue}>₹{order.total}</Text>
          <PaymentLabel order={order} />
        </View>

        <View style={[styles.actionArea, delivery && currentUser?.role === 'staff' && { flex: 0 }]}>
          {!delivery && ['pending', 'cooking'].includes(order.status) && (
            <KitchenLink order={order} />
          )}

          {delivery && (
            <DeliverySlider
              compact
              waiting={delivery === 'waiting'}
              onConfirm={handleDeliverConfirm}
            />
          )}

          {order.status === 'delivered' && (
            <View style={styles.fulfilledBadge}>
              <Ionicons name="checkmark-circle" size={14} color={COLORS.status.delivered.text} />
              <Text style={styles.fulfilledText}>{COLORS.status.delivered.label}</Text>
            </View>
          )}

          {order.status === 'cancelled' && (
            <View style={styles.cancelledBadge}>
              <Ionicons name="close-circle" size={14} color={COLORS.danger} />
              <Text style={styles.cancelledText}>{COLORS.status.cancelled.label}</Text>
            </View>
          )}
        </View>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  card: {
    position: 'relative',
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    paddingHorizontal: 13,
    paddingVertical: 11,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    ...SHADOWS.sm,
  },
  cardReady: {
    backgroundColor: COLORS.status.completed.bg,
    borderColor: COLORS.status.completed.border,
  },
  cardOverdue: {
    marginTop: 10,
    paddingTop: 15,
    borderColor: COLORS.dangerBorder,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
    gap: 8,
  },
  orderBadgeText: {
    fontFamily: FONTS.display,
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '700',
    color: COLORS.textPrimary,
    ...TYPE.tabular,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
  },
  tablePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 10,
    gap: 3,
    maxWidth: 150,
  },
  tablePillReady: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.status.completed.border,
  },
  statusBadgeReady: {
    backgroundColor: COLORS.surface,
  },
  tablePillText: {
    ...TYPE.caption,
    fontSize: 11,
    lineHeight: 14,
    color: COLORS.primaryDark,
    ...TYPE.tabular,
  },
  customerRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 7,
    gap: 5,
  },
  customerName: {
    ...TYPE.footnote,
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
  delayBadge: {
    position: 'absolute',
    top: -11,
    right: 12,
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.danger,
    borderRadius: 11,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1.5,
    borderColor: COLORS.surface,
    ...Platform.select({
      ios: {
        shadowColor: COLORS.danger,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 4,
      },
      default: {
        boxShadow: '0 2px 6px rgba(201, 52, 52, 0.28)',
      },
    }),
  },
  delayText: {
    ...TYPE.tabular,
    fontSize: 10,
    lineHeight: 13,
    fontWeight: '800',
    color: COLORS.textWhite,
    letterSpacing: 0.1,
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
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 3,
  },
  itemsContainerReady: {
    backgroundColor: COLORS.surface,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  itemQty: {
    ...TYPE.caption,
    fontWeight: '800',
    color: COLORS.primaryDark,
    minWidth: 22,
    ...TYPE.tabular,
  },
  itemNameWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexWrap: 'wrap',
  },
  itemName: {
    ...TYPE.caption,
    fontWeight: '600',
    color: COLORS.textPrimary,
    flexShrink: 1,
  },
  variantBadge: {
    backgroundColor: COLORS.surface,
    borderRadius: 7,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  variantBadgeReady: {
    backgroundColor: COLORS.primarySoft,
  },
  variantBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  itemPrice: {
    ...TYPE.caption,
    fontWeight: '700',
    color: COLORS.textSecondary,
    ...TYPE.tabular,
  },
  notesBanner: {
    marginTop: 6,
    paddingHorizontal: 2,
  },
  notesText: {
    ...TYPE.caption,
  },
  notesLabel: {
    ...TYPE.caption,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  notesValue: {
    ...TYPE.caption,
    fontWeight: '600',
    color: COLORS.primaryDark,
    textDecorationLine: 'underline',
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
    gap: 10,
  },
  cardFooterReady: {
    borderTopColor: COLORS.status.completed.border,
  },
  totalBlock: {
    flexShrink: 0,
    gap: 1,
  },
  actionArea: {
    flex: 1,
    minWidth: 0,
    alignItems: 'flex-end',
  },
  totalValue: {
    ...TYPE.headline,
    lineHeight: 20,
    fontWeight: '700',
    color: COLORS.primaryDark,
    ...TYPE.tabular,
  },
  fulfilledBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: COLORS.status.delivered.bg,
    borderWidth: 1,
    borderColor: COLORS.status.delivered.border,
  },
  fulfilledText: {
    ...TYPE.caption,
    color: COLORS.status.delivered.text,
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
