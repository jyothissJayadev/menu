// src/components/OrderDetailModal.jsx
import React, { useState } from 'react';
import {
  Alert,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, TYPE } from '../theme/colors';
import { StatusBadge } from './StatusBadge';
import { useApp } from '../context/AppContext';
import { LiquidFilterSheet } from './LiquidFilterSheet';
import { PressableScale } from './PressableScale';

export const OrderDetailModal = ({ order, visible, onClose, onEdit }) => {
  const { updateOrderStatus, revertOrderStatus, cancelOrder } = useApp();
  const [cachedOrder, setCachedOrder] = useState(order);

  if (order && cachedOrder !== order) setCachedOrder(order);

  const activeOrder = order || cachedOrder;
  if (!activeOrder) return null;

  const handleCall = () => {
    if (!activeOrder.phone) return;
    Linking.openURL(`tel:${activeOrder.phone}`).catch(() => {
      if (Platform.OS === 'web') {
        window.alert(`Customer phone: ${activeOrder.phone}`);
      } else {
        Alert.alert('Phone Number', activeOrder.phone);
      }
    });
  };

  const handleCancel = () => {
    const doCancel = async () => {
      if (await cancelOrder(activeOrder._id, 'Cancelled via staff app')) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        onClose();
      }
    };

    if (Platform.OS === 'web') {
      if (window.confirm('Are you sure you want to cancel this order?')) {
        doCancel();
      }
    } else {
      Alert.alert(
        'Cancel Order',
        'Are you sure you want to cancel this order?',
        [
          { text: 'Keep Order', style: 'cancel' },
          { text: 'Cancel Order', style: 'destructive', onPress: doCancel },
        ]
      );
    }
  };

  const handleRevert = async () => {
    if (await revertOrderStatus(activeOrder._id)) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      onClose();
    }
  };

  const changeStatus = async (status) => {
    if (await updateOrderStatus(activeOrder._id, status)) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onClose();
    }
  };

  const getRevertTarget = () => {
    if (activeOrder.status === 'cooking') return 'Pending';
    if (activeOrder.status === 'ready' && activeOrder.canUndoPreparation !== false) return 'Cooking';
    if (activeOrder.status === 'delivered') return 'Ready';
    if (activeOrder.status === 'cancelled') return 'Open';
    return null;
  };

  const revertTarget = getRevertTarget();

  const formattedTime = new Date(activeOrder.startTime).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
  const formattedDate = new Date(activeOrder.startTime).toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const orderLabel = `Order #${activeOrder.orderNumber || activeOrder.orderNo?.replace('ORD-', '') || '101'}`;

  return (
    <LiquidFilterSheet
      visible={visible && Boolean(order)}
      onClose={onClose}
      title={orderLabel}
      subtitle={`${formattedTime} · ${formattedDate}`}
      maxHeightRatio={0.86}
      headerRight={
        <View style={styles.headerBadges}>
          {onEdit && (
            <PressableScale
              style={styles.editBtn}
              haptic="light"
              onPress={() => {
                onClose();
                onEdit(activeOrder);
              }}
              accessibilityLabel="Edit order details"
            >
              <Ionicons name="create-outline" size={14} color={COLORS.primaryDark} />
              <Text style={styles.editBtnText}>Edit</Text>
            </PressableScale>
          )}
          <StatusBadge status={activeOrder.status} size="small" />
        </View>
      }
      footer={
        <View style={styles.footerContainer}>
          <View style={styles.actionsFooter}>
            {activeOrder.status === 'pending' && (
              <>
                <PressableScale
                  containerStyle={{ flex: 1 }}
                  style={[styles.actionBtn, styles.rejectBtn]}
                  haptic="light"
                  onPress={handleCancel}
                  accessibilityLabel="Reject order"
                >
                  <Ionicons name="close" size={16} color={COLORS.danger} />
                  <Text style={styles.rejectBtnText}>Reject</Text>
                </PressableScale>

                <PressableScale
                  containerStyle={{ flex: 1 }}
                  style={[styles.actionBtn, styles.primaryActionBtn]}
                  haptic="light"
                  onPress={() => changeStatus('cooking')}
                  accessibilityLabel="Accept and start cooking"
                >
                  <Ionicons name="flame" size={16} color={COLORS.textWhite} />
                  <Text style={styles.primaryActionBtnText}>Accept &amp; Cook</Text>
                </PressableScale>
              </>
            )}

            {activeOrder.status === 'cooking' && (
              <PressableScale
                containerStyle={{ flex: 1 }}
                style={[styles.actionBtn, styles.readyActionBtn]}
                haptic="light"
                onPress={() => changeStatus(activeOrder.pendingQty ? 'cooking' : 'ready')}
                accessibilityLabel={activeOrder.pendingQty ? 'Start remaining' : 'Mark ready'}
              >
                <Ionicons name="checkmark-done" size={18} color={COLORS.textWhite} />
                <Text style={styles.primaryActionBtnText}>{activeOrder.pendingQty ? 'Start remaining' : 'Mark Ready'}</Text>
              </PressableScale>
            )}

            {activeOrder.status === 'ready' && (
              <PressableScale
                containerStyle={{ flex: 1 }}
                style={[styles.actionBtn, styles.deliverActionBtn]}
                haptic="light"
                onPress={() => changeStatus('delivered')}
                accessibilityLabel="Complete delivery"
              >
                <Ionicons name="bag-check" size={18} color={COLORS.textWhite} />
                <Text style={styles.primaryActionBtnText}>Mark Delivered</Text>
              </PressableScale>
            )}

            {activeOrder.status === 'delivered' && (
              <View style={styles.deliveredNotice}>
                <Ionicons name="checkmark-circle" size={18} color={COLORS.success} />
                <Text style={styles.deliveredNoticeText}>Order delivered</Text>
              </View>
            )}
          </View>

          {['cooking', 'ready'].includes(activeOrder.status) && (
            <PressableScale style={styles.revertBtn} onPress={handleCancel} accessibilityLabel="Cancel order">
              <Text style={styles.rejectBtnText}>Cancel order</Text>
            </PressableScale>
          )}
          {revertTarget && (
            <PressableScale
              style={styles.revertBtn}
              haptic="selection"
              onPress={handleRevert}
              accessibilityLabel={`Revert status to ${revertTarget}`}
            >
              <Ionicons name="arrow-undo-outline" size={14} color={COLORS.textSecondary} />
              <Text style={styles.revertBtnText}>Revert to {revertTarget}</Text>
            </PressableScale>
          )}
        </View>
      }
    >
      <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
        {/* Customer Details Card */}
        <View style={styles.customerCard}>
          <View style={styles.customerIconContainer}>
            <Ionicons name="person" size={20} color={COLORS.primaryDark} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.customerName}>{activeOrder.customerName || activeOrder.name || 'Customer'}</Text>
            <Text style={styles.customerPhone}>{activeOrder.phone}</Text>
            <View style={styles.tableTag}>
              <Ionicons name="calendar-outline" size={12} color={COLORS.primaryDark} />
              <Text style={styles.tableText}>
                {activeOrder.date ? `${activeOrder.date} · ${activeOrder.time || 'ASAP'}` : activeOrder.table || 'Today'}
              </Text>
            </View>
          </View>
          <PressableScale
            style={styles.callButton}
            haptic="light"
            onPress={handleCall}
            accessibilityLabel="Call customer"
          >
            <Ionicons name="call" size={15} color={COLORS.textWhite} />
            <Text style={styles.callButtonText}>Call</Text>
          </PressableScale>
        </View>

        {!!activeOrder.pendingQty && activeOrder.status === 'cooking' && (
          <Text style={styles.sectionTitle}>Start {activeOrder.pendingQty} remaining in Kitchen</Text>
        )}
        <Text style={styles.sectionTitle}>Order activity</Text>
        {(activeOrder.history || []).map((entry, index) => (
          <Text key={index} style={{ color: COLORS.textSecondary, marginBottom: 6 }}>
            {entry.action} · {entry.status} · {entry.by} · {new Date(entry.at).toLocaleString()}
          </Text>
        ))}
        {activeOrder.notes ? (
          <View style={styles.notesContainer}>
            <View style={styles.notesHeader}>
              <Ionicons name="sparkles" size={15} color={COLORS.primary} />
              <Text style={styles.notesTitle}>Cake inscription &amp; notes</Text>
            </View>
            <Text style={styles.notesText}>{activeOrder.notes}</Text>
          </View>
        ) : null}

        <Text style={styles.sectionTitle}>Ordered items ({activeOrder.items.length})</Text>
        <View style={styles.itemsList}>
          {activeOrder.items.map((item, index) => (
            <View key={index} style={styles.itemRow}>
              <View style={styles.qtyBadge}>
                <Text style={styles.qtyText}>{item.qty}×</Text>
              </View>
              <View style={{ flex: 1, marginHorizontal: 10 }}>
                <View style={styles.itemNameLine}>
                  <Text style={styles.itemName}>{item.name}</Text>
                  {item.variant ? (
                    <View style={styles.variantTag}>
                      <Text style={styles.variantTagText}>{item.variant}</Text>
                    </View>
                  ) : null}
                </View>
                {item.addons && item.addons.length > 0 && (
                  <View style={styles.addonsWrapper}>
                    {item.addons.map((ad, idx) => (
                      <Text key={idx} style={styles.addonTag}>
                        + {typeof ad === 'string' ? ad : ad.name}
                      </Text>
                    ))}
                  </View>
                )}
              </View>
              <Text style={styles.itemPrice}>₹{item.price * item.qty}</Text>
            </View>
          ))}
        </View>

        {activeOrder.durationMinutes ? (
          <View style={styles.durationCard}>
            <Ionicons name="timer-outline" size={17} color={COLORS.info} />
            <Text style={styles.durationText}>
              Kitchen prep time: <Text style={{ fontWeight: '700' }}>{activeOrder.durationMinutes} min</Text>
            </Text>
          </View>
        ) : null}

        <View style={styles.billBox}>
          <Text style={styles.totalLabel}>Total</Text>
          <Text style={styles.totalValue}>₹{activeOrder.total}</Text>
        </View>
      </ScrollView>
    </LiquidFilterSheet>
  );
};

const styles = StyleSheet.create({
  headerBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  editBtn: {
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: 17,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  editBtnText: {
    ...TYPE.caption,
    color: COLORS.primaryDark,
  },
  body: {
    maxHeight: 420,
  },
  customerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    padding: 14,
    gap: 12,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    marginBottom: 12,
  },
  customerIconContainer: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  customerName: {
    ...TYPE.headline,
    color: COLORS.textPrimary,
  },
  customerPhone: {
    ...TYPE.footnote,
    color: COLORS.textSecondary,
    marginTop: 2,
    ...TYPE.tabular,
  },
  tableTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 6,
  },
  tableText: {
    ...TYPE.caption,
    color: COLORS.primaryDark,
    ...TYPE.tabular,
  },
  callButton: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 22,
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  callButtonText: {
    ...TYPE.footnote,
    fontWeight: '700',
    color: COLORS.textWhite,
  },
  notesContainer: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    marginBottom: 12,
  },
  notesHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  notesTitle: {
    ...TYPE.caption,
    color: COLORS.primaryDark,
  },
  notesText: {
    ...TYPE.subhead,
    color: COLORS.textPrimary,
  },
  sectionTitle: {
    ...TYPE.footnote,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 8,
    ...TYPE.tabular,
  },
  itemsList: {
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    marginBottom: 12,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.borderLight,
  },
  qtyBadge: {
    minWidth: 32,
    height: 28,
    paddingHorizontal: 6,
    borderRadius: 8,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyText: {
    ...TYPE.footnote,
    fontWeight: '800',
    color: COLORS.primaryDark,
    ...TYPE.tabular,
  },
  itemNameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  itemName: {
    ...TYPE.subhead,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  variantTag: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  variantTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  addonsWrapper: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  addonTag: {
    ...TYPE.caption,
    color: COLORS.textSecondary,
  },
  itemPrice: {
    ...TYPE.subhead,
    fontWeight: '700',
    color: COLORS.textPrimary,
    ...TYPE.tabular,
  },
  durationCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.infoLight,
    padding: 12,
    borderRadius: 14,
    marginBottom: 12,
  },
  durationText: {
    ...TYPE.footnote,
    color: COLORS.info,
  },
  billBox: {
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  totalLabel: {
    ...TYPE.headline,
    color: COLORS.textSecondary,
  },
  totalValue: {
    ...TYPE.title2,
    color: COLORS.primaryDark,
    ...TYPE.tabular,
  },
  footerContainer: {
    gap: 10,
  },
  actionsFooter: {
    flexDirection: 'row',
    gap: 10,
  },
  actionBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  rejectBtn: {
    backgroundColor: COLORS.dangerLight,
    borderWidth: 1,
    borderColor: COLORS.dangerBorder,
  },
  rejectBtnText: {
    ...TYPE.subhead,
    fontWeight: '700',
    color: COLORS.danger,
  },
  primaryActionBtn: {
    backgroundColor: COLORS.primary,
  },
  readyActionBtn: {
    backgroundColor: COLORS.success,
  },
  deliverActionBtn: {
    backgroundColor: COLORS.primaryDark,
  },
  primaryActionBtnText: {
    ...TYPE.subhead,
    fontWeight: '700',
    color: COLORS.textWhite,
  },
  deliveredNotice: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.successLight,
    borderRadius: 22,
  },
  deliveredNoticeText: {
    ...TYPE.subhead,
    fontWeight: '700',
    color: COLORS.success,
  },
  revertBtn: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  revertBtnText: {
    ...TYPE.footnote,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
});
