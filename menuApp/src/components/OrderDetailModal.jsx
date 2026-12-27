import { deliveryControl, hasFullWorkspace } from '../staffAccess';
import { Bill, OrderPaymentSheet } from './Billing';
import { ActivityTable } from './ActivityTable';
import { KitchenLink } from './KitchenLink';
// src/components/OrderDetailModal.jsx
import React, { useMemo, useState } from 'react';
import {
  Alert,
  Image,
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
import { resolveMediaUrl } from '../services/api';
import { LiquidFilterSheet } from './LiquidFilterSheet';
import { PressableScale } from './PressableScale';
import { orderReference, deliveryLabel, orderActivity, receiptActivity, scheduledAt } from '../productionBoard';
import { DeliverySlider } from './DeliverySlider';

function formatPrepDuration(totalMinutes) {
  const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
  if (mins < 60) return `${mins} min`;
  if (mins < 1440) {
    const hours = Math.floor(mins / 60);
    const remMins = mins % 60;
    return [
      `${hours} ${hours === 1 ? 'hr' : 'hrs'}`,
      remMins > 0 ? `${remMins} min` : null,
    ].filter(Boolean).join(' ');
  }
  const days = Math.floor(mins / 1440);
  const remHours = Math.floor((mins % 1440) / 60);
  const remMins = mins % 60;
  return [
    `${days} ${days === 1 ? 'day' : 'days'}`,
    remHours > 0 ? `${remHours} ${remHours === 1 ? 'hr' : 'hrs'}` : null,
    remMins > 0 ? `${remMins} min` : null,
  ].filter(Boolean).join(' ');
}

function OrderItemThumb({ uri }) {
  const [failedUri, setFailedUri] = useState(null);
  const showImage = Boolean(uri) && failedUri !== uri;
  return (
    <View style={styles.itemThumbBox}>
      {showImage ? (
        <Image
          source={{ uri }}
          style={styles.itemThumbImg}
          resizeMode="cover"
          onError={() => setFailedUri(uri)}
        />
      ) : (
        <View style={styles.itemThumbFallback}>
          <Ionicons name="gift-outline" size={18} color={COLORS.primary} />
        </View>
      )}
    </View>
  );
}

export const OrderDetailModal = ({
  order,
  visible,
  onClose,
  onEdit,
  receipt = false,
}) => {
  const [entry, setEntry] = useState(null);
  const { items, currentUser, updateOrderStatus, revertOrderStatus, cancelOrder } = useApp();
  const [cachedOrder, setCachedOrder] = useState(order);

  const itemById = useMemo(
    () => new Map(items.map((entry) => [String(entry._id), entry])),
    [items]
  );
  const itemByName = useMemo(
    () => new Map(items.map((entry) => [String(entry.name || '').trim().toLowerCase(), entry])),
    [items]
  );

  if (order && cachedOrder !== order) setCachedOrder(order);

  const activeOrder = order || cachedOrder;
  if (!activeOrder) return null;

  const activity = receipt ? receiptActivity(activeOrder) : orderActivity(activeOrder);

  const handleCall = (targetPhone = activeOrder.phone) => {
    if (!targetPhone) return;
    Linking.openURL(`tel:${targetPhone}`).catch(() => {
      if (Platform.OS === 'web') {
        window.alert(`Customer phone: ${targetPhone}`);
      } else {
        Alert.alert('Phone Number', targetPhone);
      }
    });
  };

  const cancelPrompt = activeOrder.amountPaid
    ? 'Cancel this order? Review the ₹' + activeOrder.amountPaid + ' refund in History.'
    : 'Cancel this order?';
  const handleCancel = () => {
    const doCancel = async () => {
      if (await cancelOrder(activeOrder._id, 'Cancelled via staff app')) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        onClose();
      }
    };

    if (Platform.OS === 'web') {
      if (window.confirm(cancelPrompt)) {
        doCancel();
      }
    } else {
      Alert.alert(
        'Cancel Order',
        cancelPrompt,
        [
          { text: 'Keep Order', style: 'cancel' },
          { text: 'Cancel Order', style: 'destructive', onPress: doCancel },
        ]
      );
    }
  };

  const handleRevert = async () => {
    const message = revertTarget === 'Stock'
      ? 'Confirm that the takeaway cakes were physically returned and can be sold again.'
      : 'Revert this order to ' + revertTarget + '?';
    const confirmed = Platform.OS === 'web' ? window.confirm(message) : await new Promise(resolve =>
      Alert.alert('Confirm reversal', message, [
        { text: 'Cancel', onPress: () => resolve(false), style: 'cancel' },
        { text: 'Revert', onPress: () => resolve(true), style: 'destructive' },
      ]));
    if (!confirmed) return;
    const saved = revertTarget === 'Stock'
      ? await updateOrderStatus(activeOrder._id, 'cancelled', 'Takeaway sale returned to stock')
      : await revertOrderStatus(activeOrder._id);
    if (saved) {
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
    if (activeOrder.status === 'delivered' && ['admin', 'manager'].includes(currentUser?.role)) {
      return activeOrder.pickupType === 'direct' ? 'Stock' : 'Ready';
    }
    if (activeOrder.status === 'cancelled' && activeOrder.pickupType !== 'direct') return 'To Make';
    return null;
  };

  const readOnly = !hasFullWorkspace(currentUser?.role) && ['delivered', 'cancelled'].includes(activeOrder.status);
  const revertTarget = readOnly ? null : getRevertTarget();

  const formattedTime = new Date(activeOrder.startTime).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
  const formattedDate = new Date(activeOrder.startTime).toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const orderLabel = orderReference(activeOrder);
  const delivery = deliveryControl(currentUser?.role, activeOrder.status);
  const hasPrimaryFooter = delivery || (hasFullWorkspace(currentUser?.role) &&
    ['pending', 'cooking', 'delivered'].includes(activeOrder.status));

  return (
    <LiquidFilterSheet
      visible={visible && Boolean(order)}
      onClose={onClose}
      title={orderLabel + (activeOrder.location === 'new' ? ' · New' : ' · Main')}
      subtitle={scheduledAt(activeOrder) === null ? `${formattedTime} · ${formattedDate}` : deliveryLabel(activeOrder)}
      maxHeightRatio={0.86}
      headerRight={
        <View style={styles.headerBadges}>
          {!readOnly && onEdit && (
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
        hasPrimaryFooter ? (
          <View style={styles.actionsFooter}>
            {!delivery && ['pending', 'cooking'].includes(activeOrder.status) && (
              <KitchenLink order={activeOrder} onClose={onClose} />
            )}
            {delivery && (
              <DeliverySlider
                waiting={delivery === 'waiting'}
                onConfirm={() => activeOrder.balanceDue ? setEntry('deliver') : changeStatus('delivered')}
              />
            )}

            {activeOrder.status === 'delivered' && (
              <View style={styles.deliveredNotice}>
                <Ionicons name="checkmark-circle" size={18} color={COLORS.status.delivered.text} />
                <Text style={styles.deliveredNoticeText}>{COLORS.status.delivered.label}</Text>
              </View>
            )}
          </View>
        ) : null
      }
    >
      <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
        {/* Customer Details Card */}
        <View style={styles.customerCard}>
          <View style={styles.customerTopRow}>
            <View style={styles.customerIconContainer}>
              <Ionicons name="person" size={20} color={COLORS.primaryDark} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.customerName}>{activeOrder.customerName || activeOrder.name || 'Customer'}</Text>
              <Text style={styles.customerPhone}>
                {activeOrder.phone || 'No phone number added'}
              </Text>
              {activeOrder.additionalPhone ? (
                <PressableScale
                  style={styles.altPhoneRow}
                  haptic="light"
                  onPress={() => handleCall(activeOrder.additionalPhone)}
                  accessibilityLabel={`Call additional number ${activeOrder.additionalPhone}`}
                >
                  <Ionicons name="call-outline" size={12} color={COLORS.primaryDark} />
                  <Text style={styles.altPhoneText}>{activeOrder.additionalPhone}</Text>
                </PressableScale>
              ) : null}
              <View style={styles.tableTag}>
                <Ionicons name="calendar-outline" size={12} color={COLORS.primaryDark} />
                <Text style={styles.tableText}>
                  {scheduledAt(activeOrder) !== null ? deliveryLabel(activeOrder) : activeOrder.pickupType === 'direct' ? 'Takeaway' : 'ASAP'}
                </Text>
              </View>
            </View>
            {(activeOrder.phone || activeOrder.additionalPhone) ? (
              <PressableScale
                style={styles.callButton}
                haptic="light"
                onPress={() => handleCall(activeOrder.phone || activeOrder.additionalPhone)}
                accessibilityLabel="Call customer"
              >
                <Ionicons name="call" size={15} color={COLORS.textWhite} />
                <Text style={styles.callButtonText}>Call</Text>
              </PressableScale>
            ) : null}
          </View>

          {activeOrder.notes ? (
            <View style={styles.customerNotesRow}>
              <Text style={styles.notesTitle}>Writing</Text>
              <Text style={styles.notesText}>{activeOrder.notes}</Text>
            </View>
          ) : null}
        </View>

        {hasFullWorkspace(currentUser?.role) && !!activeOrder.pendingQty && activeOrder.status === 'cooking' && (
          <Text style={styles.sectionTitle}>Start {activeOrder.pendingQty} remaining in Kitchen</Text>
        )}

        <Text style={styles.sectionTitle}>Ordered items ({activeOrder.items.length})</Text>
        <View style={styles.itemsList}>
          {activeOrder.items.map((item, index) => {
            const menuItem = item.custom ? null :
              itemById.get(String(item.itemId)) ||
              itemByName.get(String(item.name || '').trim().toLowerCase());
            const imageUri = resolveMediaUrl(
              item.image || menuItem?.image || menuItem?.imageUrls?.[0]
            );
            return (
              <View key={index} style={styles.itemRow}>
                <OrderItemThumb uri={imageUri} />
                <View style={styles.qtyBadge}>
                  <Text style={styles.qtyText}>{item.qty}×</Text>
                </View>
                <View style={{ flex: 1, marginRight: 8 }}>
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
                <Text style={styles.itemPrice}>₹{Math.round(item.price * 100) * item.qty / 100}</Text>
              </View>
            );
          })}
        </View>

        <Bill subtotal={activeOrder.subtotal ?? activeOrder.total} discount={activeOrder.discount}
          order={activeOrder} open={readOnly ? undefined : setEntry} manager={['admin', 'manager'].includes(currentUser?.role)} />
        {!readOnly && visible && entry && <OrderPaymentSheet kind={entry} order={activeOrder}
          close={() => setEntry(null)} onDelivered={onClose} />}

        {activeOrder.durationMinutes ? (
          <View style={styles.durationCard}>
            <Ionicons name="timer-outline" size={17} color={COLORS.info} />
            <Text style={styles.durationText}>
              Kitchen prep time: <Text style={{ fontWeight: '700' }}>{formatPrepDuration(activeOrder.durationMinutes)}</Text>
            </Text>
          </View>
        ) : null}

        {hasFullWorkspace(currentUser?.role) && <ActivityTable title="Order activity" rows={activity} />}

        {(['pending', 'cooking', 'ready'].includes(activeOrder.status) || revertTarget) && (
          <View style={styles.bottomSecondaryRow}>
            {['pending', 'cooking', 'ready'].includes(activeOrder.status) && (
              <PressableScale
                containerStyle={{ flex: 1 }}
                style={styles.bottomCancelBtn}
                haptic="light"
                onPress={handleCancel}
                accessibilityLabel="Cancel Order"
              >
                <Ionicons name="close-circle-outline" size={15} color={COLORS.danger} />
                <Text style={styles.rejectBtnText}>
                  Cancel Order
                </Text>
              </PressableScale>
            )}
            {revertTarget && (
              <PressableScale
                containerStyle={{ flex: 1 }}
                style={styles.bottomRevertBtn}
                haptic="selection"
                onPress={handleRevert}
                accessibilityLabel={`Revert status to ${revertTarget}`}
              >
                <Ionicons name="arrow-undo-outline" size={15} color={COLORS.textSecondary} />
                <Text style={styles.revertBtnText}>Revert to {revertTarget}</Text>
              </PressableScale>
            )}
          </View>
        )}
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
    flexShrink: 1,
  },
  customerCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    marginBottom: 12,
  },
  customerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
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
  altPhoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 3,
    alignSelf: 'flex-start',
  },
  altPhoneText: {
    ...TYPE.footnote,
    color: COLORS.primaryDark,
    fontWeight: '600',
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
  customerNotesRow: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.borderLight,
    gap: 2,
  },
  notesTitle: {
    ...TYPE.caption,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  notesText: {
    ...TYPE.subhead,
    fontWeight: '600',
    color: COLORS.primaryDark,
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
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.borderLight,
  },
  itemThumbBox: {
    width: 44,
    height: 44,
    borderRadius: 11,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    flexShrink: 0,
  },
  itemThumbImg: {
    width: '100%',
    height: '100%',
  },
  itemThumbFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primaryLight,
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
    marginBottom: 12,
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
  actionsFooter: {
    width: '100%',
  },
  rejectBtnText: {
    ...TYPE.subhead,
    fontWeight: '700',
    color: COLORS.danger,
  },
  deliveredNotice: {
    width: '100%',
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.status.delivered.bg,
    borderWidth: 1,
    borderColor: COLORS.status.delivered.border,
    borderRadius: 22,
  },
  deliveredNoticeText: {
    ...TYPE.subhead,
    fontWeight: '700',
    color: COLORS.status.delivered.text,
  },
  bottomSecondaryRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
    marginBottom: 10,
  },
  bottomCancelBtn: {
    minHeight: 42,
    borderRadius: 21,
    backgroundColor: COLORS.dangerLight,
    borderWidth: 1,
    borderColor: COLORS.dangerBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
  },
  bottomRevertBtn: {
    minHeight: 42,
    borderRadius: 21,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
  },
  revertBtnText: {
    ...TYPE.footnote,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
});
