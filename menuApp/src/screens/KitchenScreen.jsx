import { hasFullWorkspace } from '../staffAccess';
import { ChillerControls } from '../components/ChillerControls';
import { ActivityTable } from '../components/ActivityTable';
import { SlideToConfirm } from '../components/SlideToConfirm';
import { displayOrderNumber, kitchenActivity, finishBeforePickup, productionBoard, immediateToday, sectionsFor, timeLabel, remaining, pickupAt } from '../productionBoard';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { BlurTargetView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, concentricRadius, SHADOWS, TYPE } from '../theme/colors';
import { useApp } from '../context/AppContext';
import { useToast } from '../context/ToastContext';
import { useScreenBlurTarget } from '../context/BlurTargetContext';
import { useAccessibilityPrefs } from '../hooks/useAccessibilityPrefs';
import { Header } from '../components/Header';
import { KitchenRequestModal } from '../components/KitchenRequestModal';
import { LiquidGlassSurface } from '../components/LiquidGlassSurface';
import { LiquidFilterSheet } from '../components/LiquidFilterSheet';
import { PressableScale } from '../components/PressableScale';
import { resolveMediaUrl, reviewBatchOverride, saveBatch } from '../services/api';

const filters = {
  baking: ['All', 'Orders', 'Display'],
  live: ['All', 'Available', 'Orders'],
  history: ['All', 'Needs review', 'Orders', 'Display', 'Cancelled', 'Transfers'],
};
function matchesStageFilter(row, stageName, option) {
  if (option === 'Needs review') return Boolean(row.needsReview);
  if (option === 'Transfers') return Boolean(row.transfer);
  if (row.transfer) return false;
  if (option === 'All') return true;
  if (row.needsReview) return false;
  if (option === 'Orders') {
    return stageName === 'live' ? row.stage === 'reserved' : Boolean(row.batch.orderId || (row.cancelled && !row.requestCancelled));
  }
  if (option === 'Display') return !row.batch.orderId && (!row.cancelled || row.requestCancelled);
  if (option === 'Cancelled') return Boolean(row.cancelled || row.reverted);
  if (option === 'Available') return row.stage === 'available';
  if (option === 'Reserved') return row.stage === 'reserved';
  return true;
}
const KITCHEN_SEGMENTS = [
  { key: 'live', label: 'Chiller', icon: 'snow-outline', activeIcon: 'snow' },
  { key: 'baking', label: 'Making', icon: 'flame-outline', activeIcon: 'flame' },
  { key: 'history', label: 'History', icon: 'archive-outline', activeIcon: 'archive' },
];
const SEGMENT_PADDING = 4;
const INNER_SEGMENT_RADIUS = 16;
const OUTER_SEGMENT_RADIUS = concentricRadius(INNER_SEGMENT_RADIUS, SEGMENT_PADDING);
const label = b => [b.name, b.variant, b.location === 'new' && 'New'].filter(Boolean).join(' · ');
const sum = rows => rows.reduce((n, r) => n + (r.qty || r.reverted || r.moved || 0), 0);
const orderTag = order => order ? '#' + displayOrderNumber(order) : 'Display';
const age = (start, end) => {
  const mins = Math.max(0, Math.floor((end - start) / 60000));
  if (mins < 60) return mins + ' min';
  if (mins < 1440) return Math.floor(mins / 60) + 'h ' + mins % 60 + 'm';
  return Math.floor(mins / 1440) + 'd ' + Math.floor(mins % 1440 / 60) + 'h';
};
const stamp = date => new Date(date).toLocaleString('en-IN', {
  day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata',
});
function DatedStatus({ row, now }) {
  const { order, pickup, at, timed } = row;
  const end = pickup || at;
  const mins = (end - now) / 60000;
  const color = order && immediateToday(order, now) ? COLORS.warning
    : mins < 0 ? COLORS.danger : mins < 60 ? COLORS.warning : mins < 180 ? '#906014' : COLORS.success;
  return (
    <View>
      {(order || timed) && (
        <Text style={[s.deadline, { color, fontWeight: '700' }]}>
          {order && immediateToday(order, now) ? 'Takeaway' : (order ? 'Pickup · ' : 'Finish · ') + remaining(end, now)}
        </Text>
      )}
      {timed && <Text style={s.meta}>Finish by {timeLabel(at)}{order ? ' · ' + finishBeforePickup + ' min before pickup' : ''}{at < now ? ' · overdue' : ''}</Text>}
      {order && order.time !== 'ASAP' && <Text style={s.meta}>Pickup · {stamp(pickup)}</Text>}
    </View>
  );
}

function Quantity({ max, qty, change, showPresets = false }) {
  if (max < 2) return null;
  return (
    <View style={s.qtyRow}>
      <Text style={s.qtyLabel}>Quantity</Text>
      <View style={s.qtyControls}>
        {showPresets && (
          <View style={s.qtyPresets}>
            <PressableScale
              style={[s.qtyPresetBtn, qty === 1 && s.qtyPresetBtnActive]}
              haptic="selection"
              onPress={() => change(1)}
              accessibilityLabel="Select 1 cake"
            >
              <Text style={[s.qtyPresetText, qty === 1 && s.qtyPresetTextActive]}>1</Text>
            </PressableScale>
            <PressableScale
              style={[s.qtyPresetBtn, qty === max && s.qtyPresetBtnActive]}
              haptic="selection"
              onPress={() => change(max)}
              accessibilityLabel={`Select all ${max} cakes`}
            >
              <Text style={[s.qtyPresetText, qty === max && s.qtyPresetTextActive]}>All</Text>
            </PressableScale>
          </View>
        )}
        <View style={s.qtyStepper}>
          <Button disabled={qty <= 1} onPress={() => change(qty - 1)}>−</Button>
          <Text style={s.qtyCount}>{qty} / {max}</Text>
          <Button disabled={qty >= max} onPress={() => change(qty + 1)}>+</Button>
        </View>
      </View>
    </View>
  );
}

function BakingCard({ row, uri, now, busy, submit, open, focused }) {
  const [qty, setQty] = useState(row.qty);
  const starting = row.stage === 'pending';
  const hasCancelledOrder = Boolean(row.batch.cancelledOrderNo);
  return (
    <View style={[s.ticket, hasCancelledOrder && s.cancelledTicket, focused && s.highlight]}>
      {hasCancelledOrder && (
        <View style={s.cancelledPill}>
          <Ionicons name="close-circle" size={14} color={COLORS.danger} />
          <Text style={s.cancelledPillText}>
            {row.batch.cancelledOrderNo} cancelled · Finish for display
          </Text>
        </View>
      )}
      <Pressable accessibilityRole="button" onPress={open} style={s.ticketHeader}>
        <CakeThumb uri={uri} size={62} />
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={s.name}>{label(row.batch)} ×{row.qty}</Text>
          <Text style={[s.meta, { color: starting ? COLORS.warning : COLORS.info }]}>
            {orderTag(row.order)} · {starting ? COLORS.status.pending.label : COLORS.status.cooking.label}
          </Text>
          <DatedStatus row={row} now={now} />
          {!!row.order?.notes && <Text style={s.deadline}>{row.order.notes}</Text>}
        </View>
        <Ionicons name="chevron-forward" size={18} color={COLORS.textLight} />
      </Pressable>
      <Quantity max={row.qty} qty={qty} change={setQty} />
      <SlideToConfirm
        compact disabled={busy}
        label={starting ? 'Slide to Start' : 'Slide to Mark Ready'}
        icon={starting ? 'flame' : 'checkmark-done'}
        color={starting ? COLORS.primary : COLORS.success}
        onConfirm={() => submit({ stage: row.stage, qty, revision: row.batch.revision }, row.batch._id)}
      />
    </View>
  );
}

function LiveCard({ row, uri, price, open, focused }) {
  const reserved = row.stage === 'reserved';
  return (
    <Pressable accessibilityRole="button" onPress={open} style={[s.ticket, s.liveCard, focused && s.highlight]}>
      <View style={{ alignItems: 'center', backgroundColor: COLORS.surfaceAlt }}>
        {uri ? (
          <Image source={{ uri }} style={s.liveImage} />
        ) : (
          <View style={[s.liveImage, s.liveImageFallback]}>
            <Ionicons name="gift-outline" size={34} color={COLORS.primary} />
          </View>
        )}
        <Text style={s.liveQty}>×{row.qty}</Text>
      </View>
      <View style={{ padding: 10, gap: 3 }}>
        <Text style={s.name}>{row.batch.name}</Text>
        <View style={s.liveMetaRow}>
          <Text style={s.meta}>{row.batch.variant || 'Standard'}</Text>
          {price != null && (
            <Text style={s.livePrice}>₹{price.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</Text>
          )}
        </View>
        <Text style={[s.stockLine, reserved ? s.reserved : s.available]}>
          {reserved ? orderTag(row.order) + ' · Reserved' : 'Available'}
        </Text>
        {row.order && <Text style={s.meta}>Pickup · {row.order.time === 'ASAP' ? 'Takeaway' : stamp(pickupAt(row.order))}</Text>}
      </View>
    </Pressable>
  );
}

function historySummary(row) {
  if (row.needsReview) return `${row.overrideReason || 'Stock override'} · ${row.recordedByName || 'Staff'}`;
  if (row.transfer) return row.transfer + ' · ' + row.by;
  if (row.requestCancelled) return 'Request cancelled ×' + row.reverted;
  if (row.cancelled) return 'Order cancelled ×' + row.reverted;
  const totals = {};
  for (const [bucket, qty] of Object.entries(row.stock)) {
    if (!qty) continue;
    const stage = bucket.split('/')[0];
    const name = { available: 'In chiller', reserved: 'Reserved', sold: 'Delivered', removed: 'Removed', transferred: 'Transferred' }[stage];
    if (name) totals[name] = (totals[name] || 0) + qty;
  }
  if (row.reverted) totals.Cancelled = row.reverted;
  return Object.entries(totals).map(([name, n]) => name + ' ×' + n).join(' · ');
}

function BatchDetails({ row, staffOnly, cancelQty, busy, submit, review, close, viewOrder, now, error }) {
  const [action, setAction] = useState(cancelQty ? 'cancel' : '');
  const [reason, setReason] = useState('');
  const [qty, setQty] = useState(cancelQty || 1);
  const { batch, stage, order } = row;
  const live = ['available', 'reserved'].includes(stage);
  const canAdjustQty = row.qty >= 2 && ((!staffOnly && (live || stage === 'cooking')) || stage === 'available');
  const qtySuffix = row.qty >= 2 ? ` ×${qty}` : '';
  const revert = stage === 'cooking' ? 'Undo start' : 'Back to Making';
  const started = batch.history?.find(e => e.action === 'pending → cooking');
  const duration = started && Math.round((row.at - Date.parse(started.at)) / 60000);
  const correct = async () => {
    const saved = await submit({
      stage, qty, action, completion: row.completion, reason: reason.trim(), revision: batch.revision, orderId: row.owner,
    }, batch._id);
    if (saved) close();
  };
  return (
    <ScrollView
      style={s.requestModalScroll}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      contentContainerStyle={[s.form, { paddingBottom: 20 }]}
    >
      <Text style={s.name}>{label(batch)} · ×{row.qty || row.reverted || row.moved}</Text>
      {!action && (
        <>
          {batch.needsReview && !staffOnly && (
            <View style={s.reviewBox}>
              <Text style={s.reviewTitle}>Needs manager review</Text>
              <Text style={s.reviewSub}>
                Sold without chiller stock in {batch.location === 'new' ? 'New' : 'Main'} shop
                {batch.recordedByName ? ` by ${batch.recordedByName}` : ''}
                {batch.overrideReason ? ` · ${batch.overrideReason}` : ''}
              </Text>
              <View style={s.modalFooterRow}>
                <PressableScale
                  style={[s.modalCancelBtn, busy && { opacity: 0.5 }]}
                  disabled={busy}
                  haptic="selection"
                  onPress={() => review(batch, 'link_other')}
                >
                  <Text style={s.modalCancelBtnText}>
                    Deduct from {batch.location === 'new' ? 'Main' : 'New'}
                  </Text>
                </PressableScale>
                <PressableScale
                  style={[s.modalOkBtn, { flex: 1.2 }, busy && { opacity: 0.5 }]}
                  disabled={busy}
                  haptic="light"
                  onPress={() => review(batch, 'approve')}
                >
                  <Text style={s.modalPrimaryBtnText}>Approve as extra</Text>
                </PressableScale>
              </View>
            </View>
          )}
          {live && <Text style={s.deadline}>{batch.location === 'new' ? 'New' : 'Main'} chiller · {age(row.at, now)} in chiller</Text>}
          {(live || (stage === 'history' && !row.needsReview)) && (
            <Text style={s.meta}>{row.transfer ? 'Transferred' : row.cancelled ? 'Cancelled' : 'Ready'} {stamp(row.at)}{row.by ? ' by ' + row.by : ''}
              {!row.transfer && !row.cancelled && duration >= 0 && started ? ' · ' + duration + ' min from first start' : ''}
            </Text>
          )}
          {stage === 'history' && <Text style={s.meta}>{historySummary(row)}</Text>}
          {stage === 'history' && row.exits.map((exit, index) => (
            <Text key={index} style={s.meta}>{exit.qty} × {exit.label} after {age(row.at, exit.at)} in chiller</Text>
          ))}
          {order && (
            <View style={{ gap: 6 }}>
              <Text style={s.name}>{orderTag(order)} · {order.customerName || order.name || 'Customer'}</Text>
              <Text selectable style={s.meta}>{order.phone} · Pickup {order.time === 'ASAP' ? 'Takeaway' : stamp(pickupAt(order))}</Text>
              {!!order.notes && <Text style={s.deadline}>{order.notes}</Text>}
              <Button active onPress={() => viewOrder(order)}>View Order</Button>
            </View>
          )}
          {canAdjustQty && (
            <View style={s.qtyCard}>
              <Quantity max={row.qty} qty={qty} change={setQty} showPresets />
            </View>
          )}
          {!staffOnly && (live || stage === 'cooking') && (
            <Button disabled={busy} onPress={() => setAction('revert')}>{revert}{qtySuffix}</Button>
          )}
          {stage === 'available' && <Button disabled={busy} onPress={() => setAction('remove')}>Remove from display{qtySuffix}</Button>}
        </>
      )}
      {!!action && (
        <View style={s.actionCard}>
          <Quantity max={row.qty} qty={qty} change={setQty} showPresets />
          {action === 'remove' && (
            <View style={s.wrap}>
              {['Expired', 'Damaged', 'Other'].map(option => (
                <Button key={option} active={reason === option} onPress={() => setReason(option === 'Other' ? '' : option)}>{option}</Button>
              ))}
            </View>
          )}
          <View style={s.modalSearchBox}>
            <TextInput
              placeholder="Reason for change"
              placeholderTextColor={COLORS.textLight}
              maxLength={240}
              style={s.modalSearchInput}
              value={reason}
              onChangeText={setReason}
              returnKeyType="done"
            />
            {reason.length > 0 && (
              <Pressable onPress={() => setReason('')} hitSlop={10} accessibilityLabel="Clear reason">
                <Ionicons name="close-circle" size={17} color={COLORS.textLight} />
              </Pressable>
            )}
          </View>
          <Text style={s.meta}>
            {action === 'cancel' ? 'Remove this quantity from Making? Ready cakes will stay in the chiller.'
              : action === 'remove' ? 'This quantity will no longer be available for sale.'
              : stage === 'reserved' ? 'Delivery will be blocked until the cake is ready again.'
              : 'This will return the selected quantity to the previous stage.'}
          </Text>
          {!!error && <Text style={s.requestModalError}>{error}</Text>}
          <View style={s.modalFooterRow}>
            <PressableScale
              style={s.modalCancelBtn}
              disabled={busy}
              onPress={() => {
                Keyboard.dismiss();
                if (cancelQty) close();
                else setAction('');
              }}
              haptic="selection"
            >
              <Text style={s.modalCancelBtnText}>{action === 'cancel' ? 'Keep request' : 'Cancel'}</Text>
            </PressableScale>
            <PressableScale
              style={[
                s.modalOkBtn,
                { flex: 1.5 },
                (busy || !reason.trim()) && { opacity: 0.5 },
              ]}
              disabled={busy || !reason.trim()}
              onPress={() => {
                Keyboard.dismiss();
                correct();
              }}
              haptic="light"
            >
              <Text style={s.modalPrimaryBtnText}>
                {action === 'cancel' ? 'Cancel request' : action === 'remove' ? 'Confirm removal' : 'Confirm reversal'} ×{qty}
              </Text>
            </PressableScale>
          </View>
        </View>
      )}
      {!action && !!error && <Text style={s.requestModalError}>{error}</Text>}
      {!staffOnly && !action && <ActivityTable title="Cake activity" rows={kitchenActivity(batch)} showQty />}
      {!staffOnly && !action && !batch.orderId && ['pending', 'cooking'].includes(stage) && (
        <PressableScale
          style={[s.bottomCancelBtn, busy && { opacity: 0.5 }]}
          disabled={busy}
          haptic="light"
          onPress={() => {
            setQty(row.qty);
            setAction('cancel');
          }}
          accessibilityLabel="Cancel request"
        >
          <Ionicons name="close-circle-outline" size={16} color={COLORS.danger} />
          <Text style={s.bottomCancelBtnText}>Cancel request</Text>
        </PressableScale>
      )}
    </ScrollView>
  );
}

function CakeThumb({ uri, size = 56, radius = 14 }) {
  const [failedUri, setFailedUri] = useState(null);
  const showImage = Boolean(uri) && failedUri !== uri;
  return (
    <View style={[s.thumbBox, { width: size, height: size, borderRadius: radius }]}>
      {showImage ? (
        <Image
          source={{ uri }}
          style={s.thumbImg}
          resizeMode="cover"
          onError={() => setFailedUri(uri)}
        />
      ) : (
        <View style={s.thumbFallback}>
          <Ionicons name="gift-outline" size={Math.round(size * 0.42)} color={COLORS.primary} />
        </View>
      )}
    </View>
  );
}

function Button({ children, onPress, active, disabled, style }) {
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      haptic={active ? 'light' : 'selection'}
      style={[s.button, active && s.active, disabled && { opacity: 0.55 }, style]}
    >
      <Text style={[s.buttonLabel, active && { color: COLORS.textWhite }]}>{children}</Text>
    </PressableScale>
  );
}

export const KitchenScreen = ({ route, navigation }) => {
  const { currentUser, items, orders, batches, shop: activeShop, refreshBoard, loading, lastSync } = useApp();
  const { showToast } = useToast();
  const { reducedMotion } = useAccessibilityPrefs();
  const blurTargetRef = useScreenBlurTarget();
  const insets = useSafeAreaInsets();
  const staffOnly = !hasFullWorkspace(currentUser?.role);
  const [shop, setShop] = useState(activeShop);
  const [previousShop, setPreviousShop] = useState(activeShop);
  if (activeShop !== previousShop) {
    setPreviousShop(activeShop);
    setShop(activeShop);
  }
  const [selectedStage, setStage] = useState('live');
  const [segmentLayouts, setSegmentLayouts] = useState({});
  const pillX = useSharedValue(0);
  const pillW = useSharedValue(0);
  const [form, setForm] = useState(false);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [activityModal, setActivityModal] = useState(null);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [draftFilter, setDraftFilter] = useState('All');
  const saving = useRef(false);
  const itemById = useMemo(() => new Map(items.map(i => [String(i._id), i])), [items]);
  const getBatchImageUri = (b) => {
    const item = itemById.get(String(b?.itemId));
    return resolveMediaUrl(b?.image || item?.image || item?.imageUrls?.[0]);
  };
  const getBatchPrice = (b) => {
    const item = itemById.get(String(b?.itemId));
    if (!item) return null;
    const variantName = (b?.variant || '').trim().toLowerCase();
    if (Array.isArray(item.variants) && item.variants.length > 0 && variantName) {
      const match = item.variants.find(
        (v) => String(v.weight || '').trim().toLowerCase() === variantName
      );
      if (match) {
        const value = Number(match.offerPrice || match.price);
        return Number.isFinite(value) && value > 0 ? value : null;
      }
    }
    const singleOffer = Boolean(item.offer) && Boolean(item.offerPrice);
    const fallback = Number(singleOffer ? item.offerPrice : item.price);
    return Number.isFinite(fallback) && fallback > 0 ? fallback : null;
  };
  const [focusId, setFocusId] = useState(null);
  const [filter, setFilter] = useState('All');
  const [expanded, setExpanded] = useState({});
  const board = useMemo(() => {
    const data = productionBoard(batches, orders);
    return staffOnly ? { live: data.live, baking: [], history: [] } : data;
  }, [batches, orders, staffOnly]);
  const requestedId = staffOnly ? null : route?.params?.orderId;
  const [lastRequest, setLastRequest] = useState(null);
  if (requestedId !== lastRequest) {
    setLastRequest(requestedId);
    if (requestedId) {
      setFocusId(requestedId);
      setStage('baking');
      setFilter('All');
      setActivityModal(null);
      setQuery('');
      setError('');
    }
  }
  useEffect(() => {
    if (requestedId) navigation?.setParams({ orderId: null });
  }, [requestedId, navigation]);
  const focusOrder = orders.find(o => o._id === focusId);
  const stage = staffOnly || focusOrder?.status === 'ready' ? 'live' : selectedStage;
  if (focusOrder && !['ready', 'cooking', 'pending'].includes(focusOrder.status)) {
    setFocusId(null);
  }

  const recent = board.history.filter(r => r.cancelled && !r.requestCancelled && lastSync - r.at < 3 * 60 * 60 * 1000);
  const shopRows = stage === 'live' && !focusId
    ? board.live.filter(r => (r.batch.location || 'main') === shop) : board[stage];
  const rows = shopRows.filter(r => {
    if (focusId && r.order?._id !== focusId) return false;
    if (!matchesStageFilter(r, stage, filter)) return false;
    return [label(r.batch), r.transfer, r.order?.orderNo, orderTag(r.order), ...Object.values(r.batch.orderNumbers || {})]
      .join(' ').toLowerCase().includes(query.trim().toLowerCase());
  });
  const sections = sectionsFor(rows, stage, lastSync, expanded, Boolean(focusId));
  const open = row => { setError(''); setActivityModal(row); };
  const close = () => { setActivityModal(null); setError(''); };
  const switchTab = tab => {
    setStage(tab);
    setFocusId(null);
    setFilter('All');
    setDraftFilter('All');
    setExpanded({});
    setError('');
    setQuery('');
  };

  useEffect(() => {
    if (!navigation?.addListener) return undefined;
    const resetToDefault = () => {
      setStage('live');
      setFocusId(null);
      setFilter('All');
      setDraftFilter('All');
      setExpanded({});
      setError('');
      setQuery('');
      setFilterSheetOpen(false);
    };
    const unsubBlur = navigation.addListener('blur', resetToDefault);
    const unsubTabPress = navigation.addListener('tabPress', resetToDefault);
    return () => {
      unsubBlur();
      unsubTabPress();
    };
  }, [navigation]);

  useEffect(() => {
    const activeLayout = segmentLayouts[stage];
    if (!activeLayout) return;

    if (reducedMotion || pillW.get() === 0) {
      pillX.set(activeLayout.x);
      pillW.set(activeLayout.width);
      return;
    }

    pillX.set(
      withSpring(activeLayout.x, {
        duration: 250,
        dampingRatio: 0.88,
        reduceMotion: ReduceMotion.System,
      })
    );
    pillW.set(
      withSpring(activeLayout.width, {
        duration: 250,
        dampingRatio: 0.88,
        reduceMotion: ReduceMotion.System,
      })
    );
  }, [stage, segmentLayouts, reducedMotion, pillX, pillW]);

  const segmentPillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: pillX.get() }],
    width: pillW.get(),
    opacity: pillW.get() > 0 ? 1 : 0,
  }));

  const openFilterSheet = () => {
    setDraftFilter(filter);
    setFilterSheetOpen(true);
  };

  const applyFilterSheet = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setFilter(draftFilter);
    setFilterSheetOpen(false);
  };

  const reviewItems = useMemo(() => board.history.filter(r => r.needsReview), [board.history]);
  const handleReview = async (batch, resolution) => {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      await reviewBatchOverride(batch._id, { resolution, revision: batch.revision });
      showToast(
        resolution === 'link_other'
          ? `Linked & deducted from ${batch.location === 'new' ? 'Main' : 'New'}`
          : 'Override approved'
      );
      close();
    } catch (err) {
      setError(err.message || 'Could not review override.');
      showToast(err.message || 'Could not review override', 'error');
    } finally {
      await refreshBoard();
      saving.current = false;
      setBusy(false);
    }
  };
  const activeFilterCount = filter !== 'All' ? 1 : 0;

  const latestRow = activityModal && board[stage].find(row => row.id === activityModal.id);
  const stale = activityModal && (!latestRow || latestRow.batch.revision !== activityModal.batch.revision);
  const submit = async (data, id) => {
    if (saving.current) return false;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      await saveBatch(data, id);
      if (!id) {
        setForm(false);
        switchTab('baking');
        setQuery('');
        showToast('Display stock requested');
      } else if (data.action) {
        showToast(data.action === 'cancel' ? 'Request cancelled ×' + data.qty : data.action === 'remove' ? 'Removed from display' : 'Preparation reverted');
      } else if (data.stage === 'pending') {
        showToast(`Started preparing ×${data.qty}`);
      } else if (data.stage === 'cooking') {
        showToast(`Ready ×${data.qty}`);
      } else {
        showToast('Kitchen batch updated');
      }
      return true;
    } catch (err) {
      setError(err.message);
      showToast(err.message || 'Could not update kitchen batch', 'error');
      return false;
    } finally {
      await refreshBoard();
      saving.current = false;
      setBusy(false);
    }
  };

  const submitDisplayBatch = async (lines, due, sessionId, onLineSaved) => {
    if (saving.current) return { ok: false, error: 'Kitchen update in progress. Please wait.' };
    saving.current = true;
    setBusy(true);
    setError('');
    let requestedCount = 0;
    try {
      for (const line of lines) {
        await saveBatch({
          itemId: line.itemId,
          variant: line.variant || '',
          qty: line.quantity,
          due: due || null,
          purpose: 'display',
          requestId: `${sessionId}-${line.id}`,
        });
        onLineSaved?.(line.id);
        requestedCount += line.quantity;
      }
      switchTab('baking');
      setQuery('');
      showToast(
        requestedCount === 1
          ? '1 display cake requested'
          : `${requestedCount} display cakes requested`
      );
      return { ok: true };
    } catch (err) {
      const message = err.message || 'Could not request display stock.';
      setError(message);
      showToast(message, 'error');
      return { ok: false, error: message };
    } finally {
      await refreshBoard();
      saving.current = false;
      setBusy(false);
    }
  };

  return (
    <View style={s.screen}>
      <BlurTargetView ref={blurTargetRef} style={s.screen}>
        <View pointerEvents="none" style={s.ambientTop} />
        <View pointerEvents="none" style={s.ambientBottom} />

      <Header />
      {!staffOnly && reviewItems.length > 0 && !(stage === 'history' && filter === 'Needs review') && (
        <Pressable accessibilityRole="button" onPress={() => {
          switchTab('history');
          setFilter('Needs review');
          setDraftFilter('Needs review');
        }} style={s.reviewBanner}>
          <Text style={s.reviewBannerText}>
            {reviewItems.length} unverified {reviewItems.length === 1 ? 'sale needs' : 'sales need'} review · View →
          </Text>
        </Pressable>
      )}
      {!staffOnly && recent.length > 0 && !(stage === 'history' && filter === 'Cancelled') && (
        <Pressable accessibilityRole="button" onPress={() => {
          switchTab('history');
          setFilter('Cancelled');
          setDraftFilter('Cancelled');
        }} style={{ marginHorizontal: 16, padding: 12, backgroundColor: '#fee4e2', borderRadius: 12 }}>
          <Text style={{ color: '#9d1c17', fontWeight: '700' }}>
            {recent[0].orderNo} cancelled · {label(recent[0].batch)} · View history →
          </Text>
        </Pressable>
      )}

      {/* Floating Liquid Glass Segmented Switcher (Baking / Live / History) */}
      {!staffOnly && <View style={s.segmentWrap}>
        <LiquidGlassSurface
          radius={OUTER_SEGMENT_RADIUS}
          intensity={64}
          tone="light"
          blurTarget={null}
          contentStyle={s.segmentInner}
        >
          <View style={s.segmentBar}>
            <Animated.View pointerEvents="none" style={[s.activeSegmentPill, segmentPillStyle]} />

            {KITCHEN_SEGMENTS.map((seg) => {
              const isActive = stage === seg.key;
              const tabCount = sum(board[seg.key].filter(row => !row.transfer));
              return (
                <Pressable
                  key={seg.key}
                  onLayout={(e) => {
                    const { x, width } = e.nativeEvent.layout;
                    setSegmentLayouts((prev) => {
                      const prevL = prev[seg.key];
                      if (prevL && prevL.x === x && prevL.width === width) return prev;
                      return { ...prev, [seg.key]: { x, width } };
                    });
                  }}
                  style={s.segmentBtn}
                  onPress={() => {
                    if (stage !== seg.key) {
                      Haptics.selectionAsync().catch(() => {});
                      switchTab(seg.key);
                    } else if (focusId) {
                      Haptics.selectionAsync().catch(() => {});
                      switchTab(seg.key);
                    }
                  }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isActive }}
                >
                  <Ionicons
                    name={isActive ? seg.activeIcon : seg.icon}
                    size={15}
                    color={isActive ? COLORS.textWhite : COLORS.textSecondary}
                  />
                  <Text style={[s.segmentText, isActive && s.segmentTextActive]} numberOfLines={1}>
                    {seg.label}
                  </Text>
                  {tabCount > 0 && (
                    <View style={[s.segCountBadge, isActive && s.segCountBadgeActive]}>
                      <Text style={[s.segCountText, isActive && s.segCountTextActive]}>
                        {tabCount > 99 ? '99+' : tabCount}
                      </Text>
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>
        </LiquidGlassSurface>
      </View>}

      {/* Top Search, Filter & Request Controls (mirrors Orders bar) */}
      <View style={s.topControls}>
        {stage === 'live' && !focusId && <ChillerControls shop={shop} setShop={setShop} rows={board.live} />}
        <View style={s.topBar}>
          <LiquidGlassSurface
            radius={22}
            intensity={62}
            tone="light"
            blurTarget={null}
            style={s.searchGlass}
            contentStyle={s.searchBar}
          >
            <Ionicons name="search" size={16} color={COLORS.textSecondary} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search cake, weight or order #..."
              placeholderTextColor={COLORS.textLight}
              style={s.searchInput}
            />
            {query.length > 0 && (
              <PressableScale
                onPress={() => setQuery('')}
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
            accessibilityLabel="Open kitchen filters"
          >
            <LiquidGlassSurface
              radius={22}
              intensity={64}
              tone="light"
              blurTarget={null}
              contentStyle={[
                s.filterGlassBtn,
                activeFilterCount > 0 && s.filterGlassBtnActive,
              ]}
            >
              <Ionicons
                name="options-outline"
                size={18}
                color={activeFilterCount > 0 ? COLORS.primary : COLORS.textPrimary}
              />
              {activeFilterCount > 0 && (
                <View style={s.filterBadge}>
                  <Text style={s.filterBadgeText}>{activeFilterCount}</Text>
                </View>
              )}
            </LiquidGlassSurface>
          </PressableScale>

          {!staffOnly && <PressableScale
            style={[s.requestBtn, busy && { opacity: 0.6 }]}
            disabled={busy}
            onPress={() => { setForm(true); setError(''); }}
            haptic="light"
            accessibilityLabel="Create kitchen request"
          >
            <Ionicons name="add" size={19} color={COLORS.textWhite} />
            <Text style={s.requestBtnText}>Request</Text>
          </PressableScale>}
        </View>
      </View>

      {!!error && !form && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      <View style={{ flex: 1, overflow: 'hidden' }}>
        {focusOrder ? (
          <View style={s.focusBanner}>
            <View style={s.focusIconBox}>
              <Ionicons name="receipt-outline" size={16} color={COLORS.primaryDark} />
            </View>
            <View style={s.focusTextWrap}>
              <Text style={s.focusTitle} numberOfLines={1} ellipsizeMode="tail">
                {orderTag(focusOrder)} · {focusOrder.customerName || focusOrder.name || 'Customer'}
              </Text>
              <Text style={s.focusSub} numberOfLines={1}>
                Showing cakes for this order
              </Text>
            </View>
            <PressableScale
              onPress={() => switchTab(stage)}
              haptic="selection"
              style={s.focusClearBtn}
              accessibilityRole="button"
              accessibilityLabel="Show all kitchen orders"
            >
              <Ionicons name="close" size={14} color={COLORS.primaryDark} />
              <Text style={s.focusClearText}>Show all</Text>
            </PressableScale>
          </View>
        ) : (
          <View style={s.filtersWrap}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={s.filtersScroll}
              contentContainerStyle={s.filters}
            >
              {filters[stage].map((option) => {
                const selected = option === filter;
                const optionCount = sum(
                  shopRows.filter((r) => matchesStageFilter(r, stage, option))
                );
                return (
                  <Pressable
                    key={option}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      setFilter(option);
                      setDraftFilter(option);
                    }}
                    style={[s.filterPill, selected && s.filterPillOn]}
                  >
                    <Text style={[s.filterPillLabel, selected && s.filterPillLabelOn]}>
                      {option}
                    </Text>
                    <View
                      style={[
                        s.filterCountCircle,
                        selected && s.filterCountCircleOn,
                      ]}
                    >
                      <Text
                        style={[
                          s.filterCountText,
                          selected && s.filterCountTextOn,
                        ]}
                      >
                        {optionCount}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        )}

            <SectionList
              key={stage + (focusId || '') + filter}
              style={{ flex: 1 }}
              sections={sections}
              keyExtractor={entry => Array.isArray(entry) ? entry[0].id : entry.id}
              stickySectionHeadersEnabled={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 2, paddingBottom: insets.bottom + 130 }}
              renderSectionHeader={({ section }) => (
                <Pressable style={s.dateLayerHeader} accessibilityRole="button" accessibilityState={{ expanded: Boolean(section.open) }}
                  disabled={!!focusId}
                  onPress={() => setExpanded(old => ({ ...old, [section.key]: !section.open }))}>
                  <Text style={[s.dateLayerTitle, section.key === 'overdue' && { color: COLORS.danger }]}>{section.title}</Text>
                  <Text style={s.dateLayerCountText}>{section.qty} {section.qty === 1 ? 'cake' : 'cakes'} {focusId ? '' : section.open ? '▴' : '▾'}</Text>
                </Pressable>
              )}
              renderItem={({ item }) => {
                if (Array.isArray(item)) return (
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    {item.map((r, idx) => r
                      ? <LiveCard key={r.id} row={r} price={getBatchPrice(r.batch)} uri={getBatchImageUri(r.batch)} open={() => open(r)} focused={!!focusId} />
                      : <View key={idx} style={{ flex: 1 }} />)}
                  </View>
                );
                if (stage === 'history') {
                  const isCancelled = Boolean(item.cancelled);
                  const isReview = Boolean(item.needsReview);
                  const displayQty = item.qty || item.reverted || item.moved || 0;
                  return (
                    <Pressable
                      style={[
                        s.ticket,
                        s.ticketHeader,
                        isCancelled && s.cancelledTicket,
                        isReview && s.reviewTicket,
                      ]}
                      accessibilityRole="button"
                      onPress={() => open(item)}
                    >
                      <CakeThumb uri={getBatchImageUri(item.batch)} />
                      <View style={{ flex: 1, gap: 3 }}>
                        <Text style={s.name}>{label(item.batch)}</Text>
                        <Text
                          style={[
                            s.meta,
                            isCancelled && { color: COLORS.danger, fontWeight: '700' },
                            isReview && { color: COLORS.warning, fontWeight: '700' },
                          ]}
                        >
                          {isReview
                            ? `${item.orderNo || orderTag(item.order)} · Needs review ${timeLabel(item.at)}`
                            : `${item.transfer ? 'Transferred' : (item.orderNo || orderTag(item.order)) + ' · ' + (isCancelled ? 'Cancelled' : 'Ready')} ${timeLabel(item.at)}`}
                        </Text>
                        <Text
                          style={[
                            s.deadline,
                            isCancelled && { color: COLORS.danger },
                            isReview && { color: COLORS.warning },
                          ]}
                        >
                          {historySummary(item)}
                        </Text>
                      </View>
                      {!!displayQty && (
                        <Text
                          style={[
                            s.amount,
                            isCancelled && { color: COLORS.danger },
                            isReview && { color: COLORS.warning },
                          ]}
                        >
                          ×{displayQty}
                        </Text>
                      )}
                    </Pressable>
                  );
                }
                return <BakingCard key={item.id + item.batch.revision} row={item}
                  focused={!!focusId} now={lastSync} busy={busy} submit={submit}
                  uri={getBatchImageUri(item.batch)} open={() => open(item)} />;
              }}
              ListEmptyComponent={<Text style={s.empty}>{loading ? 'Loading kitchen…' :
                (filter !== 'All' || query || focusId) ? 'No matching cakes' :
                { baking: 'No cakes to make', live: 'The chiller is empty', history: 'No cakes ready yet' }[stage]}</Text>}
            />
      </View>
      </BlurTargetView>

      {/* Multi-Cake Display Stock Request Modal */}
      {!staffOnly && <KitchenRequestModal
        visible={form}
        onClose={() => { setForm(false); setError(''); }}
        onSubmitBatch={submitDisplayBatch}
      />}

      {/* Liquid Glass Filter Sheet */}
      <LiquidFilterSheet
        visible={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        title="Filter kitchen"
        subtitle={`Narrow down ${stage} cakes`}
        maxHeightRatio={0.48}
        headerRight={
          draftFilter !== 'All' ? (
            <PressableScale
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setDraftFilter('All');
              }}
              haptic="selection"
              style={s.sheetResetBtn}
            >
              <Text style={s.sheetResetText}>Reset</Text>
            </PressableScale>
          ) : null
        }
        footer={
          <PressableScale
            onPress={applyFilterSheet}
            haptic="light"
            style={s.sheetApplyBtn}
            accessibilityLabel="Apply filter"
          >
            <Text style={s.sheetApplyText}>Apply filter</Text>
          </PressableScale>
        }
      >
        <View style={s.sheetSection}>
          <Text style={s.sheetSectionLabel}>Show cakes</Text>
          <View style={s.sheetChipsGrid}>
            {filters[stage].map((option) => {
              const selected = draftFilter === option;
              return (
                <PressableScale
                  key={option}
                  onPress={() => setDraftFilter(option)}
                  haptic="selection"
                  style={[s.sheetChip, selected && s.sheetChipActive]}
                >
                  <Text style={[s.sheetChipText, selected && s.sheetChipTextActive]}>
                    {option}
                  </Text>
                </PressableScale>
              );
            })}
          </View>
        </View>
      </LiquidFilterSheet>

      <Modal visible={!!activityModal} transparent animationType="slide" onRequestClose={close}>
        <KeyboardAvoidingView style={s.requestModalOverlay} behavior="padding" enabled={Platform.OS !== 'web'}>
          <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close cake details" />
          <View style={[s.requestModalSheet, { paddingBottom: Math.max(insets.bottom, 12) }]}>
            <View style={s.requestModalHeader}>
              <Text style={s.modalTitle}>{activityModal?.cancelQty ? 'Cancel request?' : 'Cake details'}</Text>
              <Button onPress={close}>Close</Button>
            </View>
            {stale && <Text style={s.empty}>This batch changed. Close and reopen it to see the latest quantities.</Text>}
            {activityModal && !stale && <BatchDetails staffOnly={staffOnly} cancelQty={activityModal.cancelQty} row={latestRow} now={lastSync} busy={busy} submit={submit} review={handleReview}
              close={close} error={error} viewOrder={order => {
                close();
                navigation.navigate('Orders', { orderId: order._id });
              }} />}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
};

const row = { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 };
const input = { ...TYPE.body, color: COLORS.textPrimary, backgroundColor: COLORS.surface, paddingHorizontal: 14,
  minHeight: 46, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border };
const s = StyleSheet.create({
  highlight: { borderColor: COLORS.primary, borderWidth: 2 },
  liveCard: { flex: 1, padding: 0, overflow: 'hidden', gap: 0 },
  liveImage: { width: '100%', aspectRatio: 1.4 },
  liveImageFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primaryLight,
  },
  focusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 14,
    marginTop: 4,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorderStrong,
  },
  focusIconBox: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  focusTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  focusTitle: {
    ...TYPE.subhead,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  focusSub: {
    ...TYPE.caption,
    fontWeight: '500',
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  focusClearBtn: {
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: 17,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  focusClearText: {
    ...TYPE.caption,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  liveQty: { ...TYPE.headline, color: COLORS.primaryDark, position: 'absolute', right: 8, top: 8,
    backgroundColor: COLORS.surface, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 12 },
  liveMetaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  livePrice: { ...TYPE.footnote, fontWeight: '800', color: COLORS.primaryDark, ...TYPE.tabular },
  filtersWrap: {
    flexShrink: 0,
  },
  filtersScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  filters: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
  },
  filterPill: {
    position: 'relative',
    minHeight: 36,
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterPillOn: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.primary,
  },
  filterPillLabel: {
    ...TYPE.footnote,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  filterPillLabelOn: {
    color: COLORS.primaryDark,
    fontWeight: '700',
  },
  filterCountCircle: {
    position: 'absolute',
    top: -8,
    right: -6,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterCountCircleOn: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  filterCountText: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.primaryDark,
    ...TYPE.tabular,
  },
  filterCountTextOn: {
    color: COLORS.textWhite,
  },
  screen: { flex: 1, backgroundColor: COLORS.background, position: 'relative' },
  ambientTop: {
    position: 'absolute',
    top: -60,
    right: -70,
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: COLORS.ambientPurple,
  },
  ambientBottom: {
    position: 'absolute',
    bottom: 20,
    left: -80,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: COLORS.ambientGold,
  },
  segmentWrap: {
    paddingHorizontal: 14,
    paddingTop: 4,
    paddingBottom: 6,
  },
  segmentInner: {
    padding: SEGMENT_PADDING,
  },
  segmentBar: {
    flexDirection: 'row',
    position: 'relative',
    alignItems: 'center',
  },
  activeSegmentPill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderRadius: INNER_SEGMENT_RADIUS,
    backgroundColor: COLORS.primary,
    borderWidth: 1,
    borderColor: COLORS.primaryDark,
    ...Platform.select({
      ios: {
        shadowColor: COLORS.primaryDark,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.22,
        shadowRadius: 6,
      },
      default: {
        boxShadow: '0 2px 6px rgba(40, 9, 93, 0.22)',
      },
    }),
  },
  segmentBtn: {
    flex: 1,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: INNER_SEGMENT_RADIUS,
    gap: 5,
    zIndex: 1,
  },
  segmentText: {
    ...TYPE.caption,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  segmentTextActive: {
    color: COLORS.textWhite,
    fontWeight: '700',
  },
  segCountBadge: {
    backgroundColor: COLORS.primaryLight,
    borderRadius: 9,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segCountBadgeActive: {
    backgroundColor: COLORS.textWhite,
  },
  segCountText: {
    ...TYPE.tabular,
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  segCountTextActive: {
    color: COLORS.primaryDark,
  },
  topControls: {
    zIndex: 20,
    backgroundColor: 'transparent',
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
  requestBtn: {
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 22,
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    ...SHADOWS.sm,
  },
  requestBtnText: {
    ...TYPE.subhead,
    fontWeight: '700',
    color: COLORS.textWhite,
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
    marginBottom: 14,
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
  row: { ...row, flexWrap: 'wrap' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  button: { justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.surfaceAlt,
    minHeight: 44, borderRadius: 16, paddingHorizontal: 13 },
  active: { backgroundColor: COLORS.primary },
  buttonLabel: { ...TYPE.subhead, fontWeight: '600', color: COLORS.primary },
  form: { padding: 18, gap: 14 },
  input,
  qty: { ...input, ...TYPE.headline, textAlign: 'center', width: 66 },
  qtyCard: {
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  qtyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  qtyLabel: {
    ...TYPE.footnote,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  qtyControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  qtyPresets: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  qtyPresetBtn: {
    minHeight: 34,
    paddingHorizontal: 11,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  qtyPresetBtnActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primaryDark,
  },
  qtyPresetText: {
    ...TYPE.caption,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  qtyPresetTextActive: {
    color: COLORS.textWhite,
  },
  qtyStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  qtyCount: {
    ...TYPE.subhead,
    fontWeight: '800',
    color: COLORS.textPrimary,
    minWidth: 40,
    textAlign: 'center',
    ...TYPE.tabular,
  },
  ticket: { padding: 16, borderRadius: 18, backgroundColor: COLORS.surface, gap: 10, marginBottom: 10, borderWidth: 1, borderColor: COLORS.borderLight, ...SHADOWS.sm },
  cancelledTicket: {
    backgroundColor: '#FFF7F7',
    borderColor: COLORS.dangerBorder,
    borderLeftWidth: 4,
    borderLeftColor: COLORS.danger,
  },
  reviewBanner: {
    marginHorizontal: 16,
    marginBottom: 4,
    padding: 11,
    backgroundColor: COLORS.warningLight,
    borderWidth: 1,
    borderColor: '#F5DFAA',
    borderRadius: 12,
  },
  reviewBannerText: {
    ...TYPE.footnote,
    color: COLORS.warning,
    fontWeight: '700',
  },
  reviewTicket: {
    backgroundColor: '#FFFDF5',
    borderColor: '#F5DFAA',
    borderLeftWidth: 4,
    borderLeftColor: COLORS.warning,
  },
  reviewBox: {
    gap: 8,
    padding: 12,
    borderRadius: 14,
    backgroundColor: COLORS.warningLight,
    borderWidth: 1,
    borderColor: '#F5DFAA',
  },
  reviewTitle: {
    ...TYPE.subhead,
    fontWeight: '800',
    color: COLORS.warning,
  },
  reviewSub: {
    ...TYPE.footnote,
    color: COLORS.textSecondary,
  },
  cancelledPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: COLORS.dangerLight,
    borderWidth: 1,
    borderColor: COLORS.dangerBorder,
  },
  cancelledPillText: {
    ...TYPE.caption,
    fontWeight: '700',
    color: COLORS.danger,
  },
  ticketHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  thumbBox: {
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  thumbImg: {
    width: '100%',
    height: '100%',
  },
  thumbFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primaryLight,
  },
  selectedChoiceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 10,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    ...SHADOWS.sm,
  },
  option: { paddingVertical: 10, borderBottomWidth: 1, borderColor: COLORS.border },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { ...TYPE.headline, color: COLORS.textPrimary },
  amount: { ...TYPE.title2, ...TYPE.tabular, color: COLORS.primary },
  meta: { ...TYPE.footnote, marginTop: 2, color: COLORS.textSecondary },
  stockLine: { ...TYPE.subhead, ...TYPE.tabular, fontWeight: '600', paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, overflow: 'hidden' },
  available: { color: COLORS.success, backgroundColor: COLORS.successLight },
  reserved: { color: COLORS.warning, backgroundColor: COLORS.warningLight },
  deadline: { ...TYPE.subhead, marginTop: 2, color: COLORS.primaryDark },
  dateLayerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 6,
    marginBottom: 10,
  },
  dateLayerTitle: {
    ...TYPE.subhead,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  dateLayerCountText: {
    ...TYPE.caption,
    color: COLORS.textSecondary,
    ...TYPE.tabular,
  },
  empty: { ...TYPE.body, color: COLORS.textSecondary, textAlign: 'center', padding: 32 },
  error: { ...TYPE.body, color: COLORS.danger, paddingHorizontal: 18, marginTop: 8 },
  requestModalOverlay: {
    flex: 1,
    backgroundColor: COLORS.glass.scrim,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  requestModalSheet: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '90%',
    flexShrink: 1,
    backgroundColor: COLORS.background,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    overflow: 'hidden',
    ...SHADOWS.lg,
  },
  requestModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surface,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  requestModalScroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  actionCard: {
    gap: 12,
  },
  requestModalScrollContent: {
    flexGrow: 0,
  },
  modalSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 14,
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  modalSearchInput: {
    flex: 1,
    ...TYPE.body,
    color: COLORS.textPrimary,
    paddingVertical: 8,
  },
  matchesBox: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  noMatchesText: {
    ...TYPE.footnote,
    color: COLORS.textSecondary,
    textAlign: 'center',
    paddingVertical: 14,
  },
  requestModalError: {
    ...TYPE.footnote,
    color: COLORS.danger,
  },
  bottomCancelBtn: {
    minHeight: 44,
    borderRadius: 22,
    backgroundColor: COLORS.dangerLight,
    borderWidth: 1,
    borderColor: COLORS.dangerBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
    marginTop: 6,
  },
  bottomCancelBtnText: {
    ...TYPE.subhead,
    fontWeight: '700',
    color: COLORS.danger,
  },
  modalTitle: {
    ...TYPE.title3,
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
  modalFooterRow: {
    flexDirection: 'row',
    gap: 10,
  },
  modalCancelBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 23,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelBtnText: {
    ...TYPE.subhead,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  modalOkBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 23,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalPrimaryBtnText: {
    ...TYPE.subhead,
    fontWeight: '700',
    color: COLORS.textWhite,
  },
});
