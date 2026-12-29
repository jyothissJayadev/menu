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
import { COLORS, SHADOWS, TYPE } from '../theme/colors';
import { hasFullWorkspace } from '../staffAccess';
import { useApp } from '../context/AppContext';
import { useToast } from '../context/ToastContext';
import { useScreenBlurTarget } from '../context/BlurTargetContext';
import { useAccessibilityPrefs } from '../hooks/useAccessibilityPrefs';
import { Header } from '../components/Header';
import { ChillerControls } from '../components/ChillerControls';
import { ActivityTable } from '../components/ActivityTable';
import { KitchenRequestModal } from '../components/KitchenRequestModal';
import { PressableScale } from '../components/PressableScale';
import {
  displayOrderNumber,
  immediateToday,
  kitchenActivity,
  pickupAt,
  productionBoard,
  remaining,
  sectionsFor,
  timeLabel,
} from '../productionBoard';
import { resolveMediaUrl, saveBatch } from '../services/api';

const FILTERS = {
  live: ['All', 'Available', 'Orders'],
  baking: ['All', 'Orders', 'Display'],
  history: ['All', 'Orders', 'Display', 'Removed', 'Cancelled', 'Transfers'],
};

const TABS = [
  { key: 'live', label: 'Chiller' },
  { key: 'baking', label: 'Making' },
  { key: 'history', label: 'History' },
];

const SHORT_DAY = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  timeZone: 'Asia/Kolkata',
});

const batchLabel = b => [b.name, b.variant, b.location === 'new' && 'New'].filter(Boolean).join(' · ');
const totalQty = rows => rows.reduce((n, r) => n + (r.qty || r.reverted || r.moved || r.removedQty || 0), 0);
const orderTag = order => (order ? '#' + displayOrderNumber(order) : 'Display');

const stamp = date =>
  new Date(date).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });

const formatAge = (start, end) => {
  const mins = Math.max(0, Math.floor((end - start) / 60000));
  if (mins < 60) return `${mins}m`;
  if (mins < 1440) return `${Math.floor(mins / 60)}h ${mins % 60}m`;
  return `${Math.floor(mins / 1440)}d ${Math.floor((mins % 1440) / 60)}h`;
};

function matchesFilter(row, stageName, option) {
  if (option === 'Removed') return Boolean(row.removed);
  if (option === 'Transfers') return Boolean(row.transfer);
  if (row.transfer) return false;
  if (option === 'All') return true;
  if (row.removed) return false;
  if (option === 'Orders') {
    return stageName === 'live'
      ? row.stage === 'reserved'
      : Boolean(row.batch.orderId || (row.cancelled && !row.requestCancelled));
  }
  if (option === 'Display') return !row.batch.orderId && (!row.cancelled || row.requestCancelled);
  if (option === 'Cancelled') return Boolean(row.cancelled || row.reverted);
  if (option === 'Available') return row.stage === 'available';
  return true;
}

function madeBadge(at, now) {
  if (!at) return null;
  const days = Math.max(0, Math.floor((now - at) / 86400000));
  if (days === 0) return { label: 'Today', tone: 'fresh' };
  return { label: `${SHORT_DAY.format(at)}`, tone: days >= 3 ? 'old' : 'warn' };
}

function historyNote(row) {
  if (row.removed) {
    const reason = row.removedReason ? row.removedReason.replace(/^Audit:\s*/i, '') : '';
    return ['Removed', reason].filter(Boolean).join(' · ');
  }
  if (row.extraSale) return `Extra sale · ${row.batch.overrideReason}`;
  if (row.transfer) return row.transfer;
  if (row.requestCancelled) return 'Request cancelled';
  if (row.cancelled) return 'Order cancelled';
  const parts = [];
  const counts = {};
  for (const [bucket, qty] of Object.entries(row.stock)) {
    if (!qty) continue;
    const key = bucket.split('/')[0];
    const name = {
      available: 'In chiller',
      reserved: 'Reserved',
      sold: 'Delivered',
      removed: 'Removed',
      transferred: 'Moved',
    }[key];
    if (name) counts[name] = (counts[name] || 0) + qty;
  }
  if (row.reverted) counts.Cancelled = row.reverted;
  for (const [name, n] of Object.entries(counts)) parts.push(`${name} ×${n}`);
  return parts.join(' · ') || 'Ready';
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

function Stepper({ max, qty, onChange }) {
  if (max < 2) return null;
  return (
    <View style={s.stepperRow}>
      <Text style={s.stepperLabel}>Qty</Text>
      <View style={s.stepperControls}>
        {qty !== 1 && (
          <Pressable
            onPress={() => onChange(1)}
            style={s.quickQtyBtn}
            accessibilityLabel="Select 1"
          >
            <Text style={s.quickQtyText}>1</Text>
          </Pressable>
        )}
        {qty !== max && (
          <Pressable
            onPress={() => onChange(max)}
            style={s.quickQtyBtn}
            accessibilityLabel={`Select all ${max}`}
          >
            <Text style={s.quickQtyText}>All</Text>
          </Pressable>
        )}
        <Pressable
          disabled={qty <= 1}
          onPress={() => onChange(qty - 1)}
          style={[s.stepBtn, qty <= 1 && s.dim]}
          accessibilityLabel="Decrease quantity"
        >
          <Ionicons name="remove" size={18} color={COLORS.primaryDark} />
        </Pressable>
        <Text style={s.stepValue}>
          {qty} / {max}
        </Text>
        <Pressable
          disabled={qty >= max}
          onPress={() => onChange(qty + 1)}
          style={[s.stepBtn, qty >= max && s.dim]}
          accessibilityLabel="Increase quantity"
        >
          <Ionicons name="add" size={18} color={COLORS.primaryDark} />
        </Pressable>
      </View>
    </View>
  );
}

function MakingCard({ row, uri, now, busy, submit, open, focused }) {
  const [qty, setQty] = useState(row.qty);
  const starting = row.stage === 'pending';
  const cancelledOrderNo = row.batch.cancelledOrderNo;
  const end = row.pickup || row.at;
  const mins = (end - now) / 60000;
  const dueColor = row.order && immediateToday(row.order, now)
    ? COLORS.warning
    : mins < 0
    ? COLORS.danger
    : mins < 60
    ? COLORS.warning
    : COLORS.textSecondary;

  const dueText = row.order && immediateToday(row.order, now)
    ? 'Takeaway now'
    : row.order
    ? `Pickup ${remaining(end, now)}`
    : row.timed
    ? `Finish ${timeLabel(row.at)}`
    : 'Display stock';

  return (
    <View style={[s.card, cancelledOrderNo && s.cardDanger, focused && s.cardHighlight]}>
      {cancelledOrderNo ? (
        <View style={s.alertTag}>
          <Ionicons name="close-circle" size={13} color={COLORS.danger} />
          <Text style={s.alertTagText}>{cancelledOrderNo} cancelled · Finish for display</Text>
        </View>
      ) : null}

      <Pressable accessibilityRole="button" onPress={open} style={s.cardRow}>
        <CakeThumb uri={uri} size={58} radius={14} />
        <View style={s.cardMain}>
          <View style={s.cardTitleLine}>
            <Text style={s.cardTitle} numberOfLines={1}>
              {row.batch.name}
            </Text>
            <Text style={s.qtyBadge}>×{row.qty}</Text>
          </View>
          <Text style={s.cardSub} numberOfLines={1}>
            {[row.batch.variant || 'Standard', orderTag(row.order)].filter(Boolean).join(' · ')}
          </Text>
          <View style={s.statusMetaRow}>
            <View style={[s.dot, { backgroundColor: starting ? COLORS.warning : COLORS.info }]} />
            <Text style={[s.statusText, { color: dueColor }]} numberOfLines={1}>
              {starting ? 'To make' : 'In progress'} · {dueText}
            </Text>
          </View>
          {!!row.order?.notes && (
            <Text style={s.noteLine} numberOfLines={2}>
              {row.order.notes}
            </Text>
          )}
        </View>
        <Ionicons name="chevron-forward" size={18} color={COLORS.textLight} />
      </Pressable>

      <Stepper max={row.qty} qty={qty} onChange={setQty} />

      <PressableScale
        disabled={busy}
        haptic="light"
        style={[
          s.primaryActionBtn,
          { backgroundColor: starting ? COLORS.primary : COLORS.success },
          busy && s.dim,
        ]}
        onPress={() => submit({ stage: row.stage, qty, revision: row.batch.revision }, row.batch._id)}
        accessibilityRole="button"
        accessibilityLabel={starting ? `Start making ${qty} ${row.batch.name}` : `Mark ${qty} ${row.batch.name} ready`}
      >
        <Ionicons name={starting ? 'flame' : 'checkmark-circle'} size={17} color={COLORS.textWhite} />
        <Text style={s.primaryActionText}>
          {starting ? `Start making${row.qty > 1 ? ` (${qty})` : ''}` : `Mark ready${row.qty > 1 ? ` (${qty})` : ''}`}
        </Text>
      </PressableScale>
    </View>
  );
}

function ChillerCard({ row, uri, price, now, open, focused }) {
  const reserved = row.stage === 'reserved';
  const badge = madeBadge(row.at, now);

  return (
    <Pressable
      accessibilityRole="button"
      onPress={open}
      style={[s.gridCard, focused && s.cardHighlight]}
    >
      <View style={s.gridMedia}>
        {uri ? (
          <Image source={{ uri }} style={s.gridImage} resizeMode="cover" />
        ) : (
          <View style={[s.gridImage, s.thumbFallback]}>
            <Ionicons name="gift-outline" size={30} color={COLORS.primary} />
          </View>
        )}
        <View style={s.gridQtyPill}>
          <Text style={s.gridQtyText}>×{row.qty}</Text>
        </View>
        {badge ? (
          <View
            style={[
              s.gridDatePill,
              badge.tone === 'warn' && s.gridDateWarn,
              badge.tone === 'old' && s.gridDateOld,
            ]}
          >
            <Text style={s.gridDateText}>{badge.label}</Text>
          </View>
        ) : null}
      </View>

      <View style={s.gridBody}>
        <Text style={s.gridTitle} numberOfLines={1}>
          {row.batch.name}
        </Text>
        <View style={s.gridMetaRow}>
          <Text style={s.gridSub} numberOfLines={1}>
            {row.batch.variant || 'Standard'}
          </Text>
          {price != null && (
            <Text style={s.gridPrice}>
              ₹{price.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
            </Text>
          )}
        </View>
        <View style={[s.statePill, reserved ? s.stateReserved : s.stateAvailable]}>
          <Text style={[s.statePillText, { color: reserved ? COLORS.warning : COLORS.success }]} numberOfLines={1}>
            {reserved ? `${orderTag(row.order)} Booked` : 'Available'}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

function BatchSheet({ row, staffOnly, busy, submit, close, viewOrder, now, error }) {
  const [action, setAction] = useState('');
  const [reason, setReason] = useState('');
  const [qty, setQty] = useState(row.qty || 1);
  const { batch, stage, order } = row;
  const live = ['available', 'reserved'].includes(stage);
  const canAdjustQty = row.qty >= 2 && ((!staffOnly && (live || stage === 'cooking')) || stage === 'available');
  const revertLabel = stage === 'cooking' ? 'Undo start' : 'Move back to Making';

  const runAction = async () => {
    const saved = await submit(
      {
        stage,
        qty,
        action,
        completion: row.completion,
        reason: reason.trim(),
        revision: batch.revision,
        orderId: row.owner,
      },
      batch._id
    );
    if (saved) close();
  };

  return (
    <ScrollView
      style={s.modalScroll}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      contentContainerStyle={s.modalContent}
    >
      <View style={s.detailHero}>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={s.detailTitle}>{batchLabel(batch)}</Text>
          <Text style={s.detailSub}>
            {row.removed ? 'Removed' : live ? `${batch.location === 'new' ? 'New' : 'Main'} chiller · ${formatAge(row.at, now)}` : stamp(row.at)}
          </Text>
        </View>
        <View style={s.detailQtyBox}>
          <Text style={s.detailQtyText}>
            {row.removed ? `−${row.removedQty}` : `×${row.qty || row.reverted || row.moved || 0}`}
          </Text>
        </View>
      </View>

      {stage === 'history' && (
        <View style={s.infoBox}>
          <Text style={s.infoLine}>{historyNote(row)}</Text>
          {row.by ? <Text style={s.infoMeta}>{stamp(row.at)} · {row.by}</Text> : null}
          {row.exits.map((exit, idx) => (
            <Text key={idx} style={s.infoMeta}>
              {exit.qty} × {exit.label} after {formatAge(row.at, exit.at)}
            </Text>
          ))}
        </View>
      )}

      {order && !action && (
        <View style={s.infoBox}>
          <View style={s.orderBoxTop}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={s.infoLine}>
                {orderTag(order)} · {order.customerName || order.name || 'Customer'}
              </Text>
              <Text selectable style={s.infoMeta}>
                {[order.phone, order.time === 'ASAP' ? 'Takeaway' : stamp(pickupAt(order))]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
            <PressableScale style={s.viewOrderBtn} onPress={() => viewOrder(order)} haptic="selection">
              <Text style={s.viewOrderText}>Open</Text>
            </PressableScale>
          </View>
          {!!order.notes && <Text style={s.noteLine}>{order.notes}</Text>}
        </View>
      )}

      {!action ? (
        <>
          {canAdjustQty && (
            <View style={s.infoBox}>
              <Stepper max={row.qty} qty={qty} onChange={setQty} />
            </View>
          )}

          {((!staffOnly && (live || stage === 'cooking')) || stage === 'available') && (
            <View style={s.detailActions}>
              {!staffOnly && (live || stage === 'cooking') && (
                <PressableScale
                  disabled={busy}
                  onPress={() => setAction('revert')}
                  style={[s.secondaryBtn, busy && s.dim]}
                  haptic="selection"
                >
                  <Ionicons name="arrow-undo-outline" size={16} color={COLORS.primaryDark} />
                  <Text style={s.secondaryBtnText}>{revertLabel}</Text>
                </PressableScale>
              )}
              {stage === 'available' && (
                <PressableScale
                  disabled={busy}
                  onPress={() => setAction('remove')}
                  style={[s.dangerOutlineBtn, busy && s.dim]}
                  haptic="selection"
                >
                  <Ionicons name="trash-outline" size={16} color={COLORS.danger} />
                  <Text style={s.dangerOutlineText}>Remove</Text>
                </PressableScale>
              )}
            </View>
          )}

          {!staffOnly && !batch.orderId && ['pending', 'cooking'].includes(stage) && (
            <PressableScale
              disabled={busy}
              onPress={() => {
                setQty(row.qty);
                setAction('cancel');
              }}
              style={[s.dangerOutlineBtn, busy && s.dim]}
              haptic="light"
            >
              <Ionicons name="close-circle-outline" size={16} color={COLORS.danger} />
              <Text style={s.dangerOutlineText}>Cancel request</Text>
            </PressableScale>
          )}

          {!!error && <Text style={s.errorText}>{error}</Text>}
          {!staffOnly && <ActivityTable title="Activity" rows={kitchenActivity(batch)} showQty />}
        </>
      ) : (
        <View style={s.actionForm}>
          <Stepper max={row.qty} qty={qty} onChange={setQty} />

          {action === 'remove' && (
            <View style={s.chipRow}>
              {['Expired', 'Damaged', 'Other'].map(opt => {
                const selected = reason === opt;
                return (
                  <Pressable
                    key={opt}
                    onPress={() => setReason(opt === 'Other' ? '' : opt)}
                    style={[s.reasonChip, selected && s.reasonChipActive]}
                  >
                    <Text style={[s.reasonChipText, selected && s.reasonChipTextActive]}>
                      {opt}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}

          <TextInput
            placeholder="Reason"
            placeholderTextColor={COLORS.textLight}
            maxLength={240}
            style={s.reasonInput}
            value={reason}
            onChangeText={setReason}
            returnKeyType="done"
          />

          {!!error && <Text style={s.errorText}>{error}</Text>}

          <View style={s.modalBtns}>
            <PressableScale
              style={s.cancelModalBtn}
              disabled={busy}
              onPress={() => {
                Keyboard.dismiss();
                setAction('');
              }}
              haptic="selection"
            >
              <Text style={s.cancelModalText}>Back</Text>
            </PressableScale>
            <PressableScale
              style={[
                s.confirmModalBtn,
                action !== 'revert' && { backgroundColor: COLORS.danger },
                (busy || !reason.trim()) && s.dim,
              ]}
              disabled={busy || !reason.trim()}
              onPress={() => {
                Keyboard.dismiss();
                runAction();
              }}
              haptic="light"
            >
              <Text style={s.confirmModalText}>
                {action === 'cancel' ? 'Cancel request' : action === 'remove' ? 'Remove' : 'Confirm'} ×{qty}
              </Text>
            </PressableScale>
          </View>
        </View>
      )}
    </ScrollView>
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

  const routeStage = ['baking', 'history'].includes(route?.params?.stage)
    ? route.params.stage
    : 'live';
  const [selectedStage, setStage] = useState(routeStage);
  const [lastRouteStage, setLastRouteStage] = useState(routeStage);
  if (routeStage !== lastRouteStage) {
    setLastRouteStage(routeStage);
    setStage(routeStage);
  }
  const [segmentLayouts, setSegmentLayouts] = useState({});
  const pillX = useSharedValue(0);
  const pillW = useSharedValue(0);

  const [requestOpen, setRequestOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [detailRow, setDetailRow] = useState(null);
  const [focusId, setFocusId] = useState(null);
  const [filter, setFilter] = useState('All');
  const [expanded, setExpanded] = useState({});
  const saving = useRef(false);

  const itemById = useMemo(() => new Map(items.map(i => [String(i._id), i])), [items]);

  const getBatchImageUri = b => {
    const item = itemById.get(String(b?.itemId));
    return resolveMediaUrl(b?.image || item?.image || item?.imageUrls?.[0]);
  };

  const getBatchPrice = b => {
    const item = itemById.get(String(b?.itemId));
    if (!item) return null;
    const variantName = (b?.variant || '').trim().toLowerCase();
    if (Array.isArray(item.variants) && item.variants.length > 0 && variantName) {
      const match = item.variants.find(
        v => String(v.weight || '').trim().toLowerCase() === variantName
      );
      if (match) {
        const value = Number(match.offerPrice || match.price);
        return Number.isFinite(value) && value > 0 ? value : null;
      }
    }
    const fallback = Number(item.offer && item.offerPrice ? item.offerPrice : item.price);
    return Number.isFinite(fallback) && fallback > 0 ? fallback : null;
  };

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
      setDetailRow(null);
      setQuery('');
      setError('');
    }
  }

  useEffect(() => {
    if (requestedId) navigation?.setParams({ orderId: undefined, stage: 'baking' });
  }, [requestedId, navigation]);

  const focusOrder = orders.find(o => o._id === focusId);
  const stage = staffOnly || focusOrder?.status === 'ready' ? 'live' : selectedStage;
  if (focusOrder && !['ready', 'cooking', 'pending'].includes(focusOrder.status)) {
    setFocusId(null);
  }

  const recentCancelled = board.history.filter(
    r => r.cancelled && !r.requestCancelled && lastSync - r.at < 3 * 60 * 60 * 1000
  );

  const shopRows =
    stage === 'live' && !focusId
      ? board.live.filter(r => (r.batch.location || 'main') === shop)
      : board[stage];

  const rows = shopRows.filter(r => {
    if (focusId && r.order?._id !== focusId) return false;
    if (!matchesFilter(r, stage, filter)) return false;
    if (!query.trim()) return true;
    return [
      batchLabel(r.batch),
      r.transfer,
      r.removedReason,
      r.order?.orderNo,
      orderTag(r.order),
      ...Object.values(r.batch.orderNumbers || {}),
    ]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase());
  });

  const sections = sectionsFor(rows, stage, lastSync, expanded, Boolean(focusId));

  const switchTab = tab => {
    setStage(tab);
    navigation?.setParams?.({ stage: tab === 'live' ? undefined : tab });
    setFocusId(null);
    setFilter('All');
    setExpanded({});
    setError('');
    setQuery('');
  };

  useEffect(() => {
    if (!navigation?.addListener) return undefined;
    const reset = () => {
      setStage('live');
      navigation?.setParams?.({ stage: undefined });
      setFocusId(null);
      setFilter('All');
      setExpanded({});
      setError('');
      setQuery('');
    };
    const unsubBlur = Platform.OS === 'web' ? undefined : navigation.addListener('blur', reset);
    const unsubTabPress = navigation.addListener('tabPress', reset);
    return () => {
      unsubBlur?.();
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
        duration: 240,
        dampingRatio: 0.9,
        reduceMotion: ReduceMotion.System,
      })
    );
    pillW.set(
      withSpring(activeLayout.width, {
        duration: 240,
        dampingRatio: 0.9,
        reduceMotion: ReduceMotion.System,
      })
    );
  }, [stage, segmentLayouts, reducedMotion, pillX, pillW]);

  const pillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: pillX.get() }],
    width: pillW.get(),
    opacity: pillW.get() > 0 ? 1 : 0,
  }));

  const latestRow = detailRow && board[stage].find(r => r.id === detailRow.id);
  const stale = detailRow && (!latestRow || latestRow.batch.revision !== detailRow.batch.revision);

  const submit = async (data, id) => {
    if (saving.current) return false;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      await saveBatch(data, id);
      if (!id) {
        setRequestOpen(false);
        switchTab('baking');
        showToast('Display stock requested');
      } else if (data.action) {
        showToast(
          data.action === 'cancel'
            ? `Request cancelled ×${data.qty}`
            : data.action === 'remove'
            ? 'Removed from chiller'
            : 'Moved back'
        );
      } else if (data.stage === 'pending') {
        showToast(`Started ×${data.qty}`);
      } else if (data.stage === 'cooking') {
        showToast(`Ready ×${data.qty}`);
      } else {
        showToast('Updated');
      }
      return true;
    } catch (err) {
      setError(err.message);
      showToast(err.message || 'Could not update kitchen', 'error');
      return false;
    } finally {
      await refreshBoard();
      saving.current = false;
      setBusy(false);
    }
  };

  const submitDisplayBatch = async (lines, due, sessionId, onLineSaved) => {
    if (saving.current) return { ok: false, error: 'Kitchen update in progress.' };
    saving.current = true;
    setBusy(true);
    setError('');
    let count = 0;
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
        count += line.quantity;
      }
      switchTab('baking');
      showToast(count === 1 ? '1 cake requested' : `${count} cakes requested`);
      return { ok: true };
    } catch (err) {
      const msg = err.message || 'Could not request cakes.';
      setError(msg);
      showToast(msg, 'error');
      return { ok: false, error: msg };
    } finally {
      await refreshBoard();
      saving.current = false;
      setBusy(false);
    }
  };

  return (
    <View style={s.screen}>
      <BlurTargetView ref={blurTargetRef} style={s.screen}>
        <Header />

        {!staffOnly && recentCancelled.length > 0 && !(stage === 'history' && filter === 'Cancelled') && (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              switchTab('history');
              setFilter('Cancelled');
            }}
            style={s.cancelBanner}
          >
            <Ionicons name="alert-circle" size={16} color={COLORS.danger} />
            <Text style={s.cancelBannerText} numberOfLines={1}>
              {recentCancelled[0].orderNo} cancelled · {batchLabel(recentCancelled[0].batch)}
            </Text>
            <Ionicons name="chevron-forward" size={15} color={COLORS.danger} />
          </Pressable>
        )}

        {/* Calm segmented tab bar */}
        {!staffOnly && (
          <View style={s.tabBarWrap}>
            <View style={s.tabTrack}>
              <Animated.View pointerEvents="none" style={[s.tabPill, pillStyle]} />
              {TABS.map(tab => {
                const active = stage === tab.key;
                const count = totalQty(board[tab.key].filter(r => !r.transfer));
                return (
                  <Pressable
                    key={tab.key}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    onLayout={e => {
                      const { x, width } = e.nativeEvent.layout;
                      setSegmentLayouts(prev => {
                        const prevL = prev[tab.key];
                        if (prevL && prevL.x === x && prevL.width === width) return prev;
                        return { ...prev, [tab.key]: { x, width } };
                      });
                    }}
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      switchTab(tab.key);
                    }}
                    style={s.tabBtn}
                  >
                    <Text style={[s.tabLabel, active && s.tabLabelActive]}>{tab.label}</Text>
                    {count > 0 && tab.key !== 'history' && (
                      <Text style={[s.tabCount, active && s.tabCountActive]}>
                        {count > 99 ? '99+' : count}
                      </Text>
                    )}
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        {/* Search + Add button */}
        <View style={s.searchRow}>
          <View style={s.searchBox}>
            <Ionicons name="search" size={16} color={COLORS.textLight} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search cakes or order #"
              placeholderTextColor={COLORS.textLight}
              style={s.searchInput}
            />
            {query.length > 0 && (
              <Pressable onPress={() => setQuery('')} hitSlop={10} accessibilityLabel="Clear search">
                <Ionicons name="close-circle" size={17} color={COLORS.textLight} />
              </Pressable>
            )}
          </View>

          {!staffOnly && (
            <PressableScale
              disabled={busy}
              onPress={() => {
                setRequestOpen(true);
                setError('');
              }}
              haptic="light"
              style={[s.addBtn, busy && s.dim]}
              accessibilityLabel="Add cakes to make"
            >
              <Ionicons name="add" size={19} color={COLORS.textWhite} />
              <Text style={s.addBtnText}>Add</Text>
            </PressableScale>
          )}
        </View>

        {/* Shop switcher + 1-tap Move / Count on Chiller tab */}
        {stage === 'live' && !focusId && (
          <ChillerControls shop={shop} setShop={setShop} rows={board.live} />
        )}

        {/* Focus order banner OR quiet inline filter strip */}
        {focusOrder ? (
          <View style={s.focusBanner}>
            <Text style={s.focusText} numberOfLines={1}>
              {orderTag(focusOrder)} · {focusOrder.customerName || focusOrder.name || 'Customer'}
            </Text>
            <Pressable onPress={() => switchTab(stage)} hitSlop={8} style={s.focusClear}>
              <Text style={s.focusClearText}>Show all</Text>
            </Pressable>
          </View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={s.filterScroll}
            contentContainerStyle={s.filterRow}
          >
            {FILTERS[stage].map(option => {
              const selected = option === filter;
              const count = totalQty(shopRows.filter(r => matchesFilter(r, stage, option)));
              return (
                <Pressable
                  key={option}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setFilter(option);
                  }}
                  style={[s.filterChip, selected && s.filterChipActive]}
                >
                  <Text style={[s.filterChipText, selected && s.filterChipTextActive]}>
                    {option}
                  </Text>
                  <Text style={[s.filterChipCount, selected && s.filterChipCountActive]}>
                    {count}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}

        {!!error && !requestOpen && !detailRow && (
          <Text accessibilityRole="alert" style={s.inlineError}>
            {error}
          </Text>
        )}

        <SectionList
          key={stage + (focusId || '') + filter}
          style={{ flex: 1 }}
          sections={sections}
          keyExtractor={entry => (Array.isArray(entry) ? entry[0].id : entry.id)}
          stickySectionHeadersEnabled={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            paddingHorizontal: 14,
            paddingTop: 4,
            paddingBottom: insets.bottom + 120,
          }}
          renderSectionHeader={({ section }) => (
            <Pressable
              disabled={!!focusId}
              accessibilityRole="button"
              accessibilityState={{ expanded: Boolean(section.open) }}
              onPress={() => setExpanded(old => ({ ...old, [section.key]: !section.open }))}
              style={s.sectionHeader}
            >
              <Text
                style={[
                  s.sectionTitle,
                  section.key === 'overdue' && { color: COLORS.danger },
                ]}
              >
                {section.title}
              </Text>
              <View style={s.sectionRight}>
                <Text style={s.sectionCount}>
                  {section.qty} {section.qty === 1 ? 'cake' : 'cakes'}
                </Text>
                {!focusId && (
                  <Ionicons
                    name={section.open ? 'chevron-up' : 'chevron-down'}
                    size={15}
                    color={COLORS.textLight}
                  />
                )}
              </View>
            </Pressable>
          )}
          renderItem={({ item }) => {
            if (Array.isArray(item)) {
              return (
                <View style={s.gridRow}>
                  {item.map((r, idx) =>
                    r ? (
                      <ChillerCard
                        key={r.id}
                        row={r}
                        now={lastSync}
                        price={getBatchPrice(r.batch)}
                        uri={getBatchImageUri(r.batch)}
                        open={() => {
                          setError('');
                          setDetailRow(r);
                        }}
                        focused={!!focusId}
                      />
                    ) : (
                      <View key={idx} style={{ flex: 1 }} />
                    )
                  )}
                </View>
              );
            }

            if (stage === 'history') {
              const isDanger = Boolean(item.cancelled || item.removed);
              const qty = item.qty || item.reverted || item.moved || item.removedQty || 0;
              return (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setError('');
                    setDetailRow(item);
                  }}
                  style={[s.historyRow, isDanger && s.cardDanger]}
                >
                  <CakeThumb uri={getBatchImageUri(item.batch)} size={48} radius={12} />
                  <View style={s.cardMain}>
                    <Text style={s.cardTitle} numberOfLines={1}>
                      {batchLabel(item.batch)}
                    </Text>
                    <Text
                      style={[s.cardSub, isDanger && { color: COLORS.danger }]}
                      numberOfLines={1}
                    >
                      {historyNote(item)}
                    </Text>
                  </View>
                  <View style={s.historyRight}>
                    {!!qty && (
                      <Text style={[s.qtyBadge, isDanger && { color: COLORS.danger }]}>
                        {item.removed ? `−${qty}` : `×${qty}`}
                      </Text>
                    )}
                    <Text style={s.historyTime}>{timeLabel(item.at)}</Text>
                  </View>
                </Pressable>
              );
            }

            return (
              <MakingCard
                key={item.id + item.batch.revision}
                row={item}
                focused={!!focusId}
                now={lastSync}
                busy={busy}
                submit={submit}
                uri={getBatchImageUri(item.batch)}
                open={() => {
                  setError('');
                  setDetailRow(item);
                }}
              />
            );
          }}
          ListEmptyComponent={
            <View style={s.emptyBox}>
              <Ionicons
                name={stage === 'live' ? 'snow-outline' : stage === 'baking' ? 'flame-outline' : 'archive-outline'}
                size={32}
                color={COLORS.textLight}
              />
              <Text style={s.emptyText}>
                {loading
                  ? 'Loading kitchen…'
                  : filter !== 'All' || query || focusId
                  ? 'No matching cakes'
                  : {
                      live: 'No cakes in this chiller',
                      baking: 'Nothing to make right now',
                      history: 'No history yet',
                    }[stage]}
              </Text>
            </View>
          }
        />
      </BlurTargetView>

      {!staffOnly && (
        <KitchenRequestModal
          visible={requestOpen}
          onClose={() => {
            setRequestOpen(false);
            setError('');
          }}
          onSubmitBatch={submitDisplayBatch}
        />
      )}

      <Modal
        visible={!!detailRow}
        transparent
        animationType="slide"
        onRequestClose={() => {
          setDetailRow(null);
          setError('');
        }}
      >
        <KeyboardAvoidingView
          style={s.modalOverlay}
          behavior="padding"
          enabled={Platform.OS !== 'web'}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => {
              setDetailRow(null);
              setError('');
            }}
            accessibilityLabel="Close details"
          />
          <View style={[s.modalSheet, { paddingBottom: Math.max(insets.bottom, 14) }]}>
            <View style={s.modalHandle} />
            <View style={s.modalHeader}>
              <Text style={s.modalHeaderTitle}>Cake details</Text>
              <Pressable
                onPress={() => {
                  setDetailRow(null);
                  setError('');
                }}
                hitSlop={10}
                style={s.modalCloseBtn}
                accessibilityLabel="Close"
              >
                <Ionicons name="close" size={18} color={COLORS.textSecondary} />
              </Pressable>
            </View>
            {stale && (
              <Text style={s.emptyText}>
                Stock changed. Close and reopen to see the latest count.
              </Text>
            )}
            {detailRow && !stale && (
              <BatchSheet
                staffOnly={staffOnly}
                row={latestRow}
                now={lastSync}
                busy={busy}
                submit={submit}
                close={() => {
                  setDetailRow(null);
                  setError('');
                }}
                error={error}
                viewOrder={order => {
                  setDetailRow(null);
                  setError('');
                  navigation.navigate('Orders', { orderId: order._id, section: undefined });
                }}
              />
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
};

const s = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  dim: {
    opacity: 0.45,
  },
  cancelBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 14,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: COLORS.dangerLight,
    borderWidth: 1,
    borderColor: COLORS.dangerBorder,
  },
  cancelBannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.danger,
  },
  tabBarWrap: {
    paddingHorizontal: 14,
    paddingTop: 2,
    paddingBottom: 8,
  },
  tabTrack: {
    flexDirection: 'row',
    position: 'relative',
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 16,
    padding: 3,
  },
  tabPill: {
    position: 'absolute',
    top: 3,
    bottom: 3,
    left: 0,
    borderRadius: 13,
    backgroundColor: COLORS.primary,
  },
  tabBtn: {
    flex: 1,
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    zIndex: 1,
  },
  tabLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  tabLabelActive: {
    color: COLORS.textWhite,
    fontWeight: '700',
  },
  tabCount: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textLight,
    ...TYPE.tabular,
  },
  tabCountActive: {
    color: 'rgba(255,255,255,0.85)',
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingBottom: 8,
    gap: 8,
  },
  searchBox: {
    flex: 1,
    minHeight: 42,
    borderRadius: 14,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: COLORS.textPrimary,
    paddingVertical: 6,
  },
  addBtn: {
    minHeight: 42,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  addBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textWhite,
  },
  focusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 14,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: COLORS.primaryLight,
    gap: 10,
  },
  focusText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  focusClear: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
  },
  focusClearText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  filterScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 2,
    paddingBottom: 10,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 17,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  filterChipActive: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.primaryBorderStrong,
  },
  filterChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  filterChipTextActive: {
    color: COLORS.primaryDark,
    fontWeight: '700',
  },
  filterChipCount: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textLight,
    ...TYPE.tabular,
  },
  filterChipCountActive: {
    color: COLORS.primary,
  },
  inlineError: {
    fontSize: 13,
    color: COLORS.danger,
    paddingHorizontal: 16,
    paddingBottom: 6,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
    paddingTop: 10,
    paddingBottom: 8,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  sectionRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  sectionCount: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textLight,
    ...TYPE.tabular,
  },
  gridRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  gridCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    overflow: 'hidden',
    ...SHADOWS.sm,
  },
  gridMedia: {
    position: 'relative',
    backgroundColor: COLORS.surfaceAlt,
  },
  gridImage: {
    width: '100%',
    aspectRatio: 1.35,
  },
  gridQtyPill: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  gridQtyText: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.primaryDark,
    ...TYPE.tabular,
  },
  gridDatePill: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    backgroundColor: 'rgba(23, 14, 38, 0.72)',
    borderRadius: 7,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  gridDateWarn: {
    backgroundColor: 'rgba(180, 83, 9, 0.90)',
  },
  gridDateOld: {
    backgroundColor: 'rgba(201, 52, 52, 0.92)',
  },
  gridDateText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.textWhite,
    ...TYPE.tabular,
  },
  gridBody: {
    padding: 10,
    gap: 4,
  },
  gridTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  gridMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  gridSub: {
    fontSize: 12,
    color: COLORS.textSecondary,
    flexShrink: 1,
  },
  gridPrice: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primaryDark,
    ...TYPE.tabular,
  },
  statePill: {
    marginTop: 2,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    alignSelf: 'flex-start',
  },
  stateAvailable: {
    backgroundColor: COLORS.successLight,
  },
  stateReserved: {
    backgroundColor: COLORS.warningLight,
  },
  statePillText: {
    fontSize: 11,
    fontWeight: '700',
    ...TYPE.tabular,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 14,
    gap: 10,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    ...SHADOWS.sm,
  },
  cardDanger: {
    backgroundColor: '#FFF7F7',
    borderColor: COLORS.dangerBorder,
  },
  cardHighlight: {
    borderColor: COLORS.primary,
    borderWidth: 2,
  },
  alertTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: COLORS.dangerLight,
  },
  alertTagText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.danger,
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  cardMain: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  cardTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  cardSub: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  qtyBadge: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.primaryDark,
    ...TYPE.tabular,
  },
  statusMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 1,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 1,
  },
  noteLine: {
    fontSize: 12,
    color: COLORS.primaryDark,
    marginTop: 2,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 2,
  },
  stepperLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  stepperControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  quickQtyBtn: {
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: COLORS.surfaceAlt,
    justifyContent: 'center',
    alignItems: 'center',
  },
  quickQtyText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  stepBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepValue: {
    minWidth: 42,
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.textPrimary,
    ...TYPE.tabular,
  },
  primaryActionBtn: {
    minHeight: 44,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  primaryActionText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textWhite,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  historyRight: {
    alignItems: 'flex-end',
    gap: 2,
    flexShrink: 0,
  },
  historyTime: {
    fontSize: 11,
    fontWeight: '500',
    color: COLORS.textLight,
    ...TYPE.tabular,
  },
  thumbBox: {
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceAlt,
    flexShrink: 0,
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
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 56,
    gap: 10,
  },
  emptyText: {
    fontSize: 14,
    fontWeight: '500',
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: COLORS.glass.scrim,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  modalSheet: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '88%',
    backgroundColor: COLORS.background,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 10,
    overflow: 'hidden',
    ...SHADOWS.lg,
  },
  modalHandle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.border,
    marginBottom: 6,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.borderLight,
  },
  modalHeaderTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  modalCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalScroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  modalContent: {
    padding: 16,
    gap: 12,
    paddingBottom: 24,
  },
  detailHero: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  detailTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  detailSub: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  detailQtyBox: {
    backgroundColor: COLORS.primaryLight,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  detailQtyText: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.primaryDark,
    ...TYPE.tabular,
  },
  infoBox: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 12,
    gap: 6,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  infoLine: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  infoMeta: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  orderBoxTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  viewOrderBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: COLORS.primaryLight,
  },
  viewOrderText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  detailActions: {
    flexDirection: 'row',
    gap: 10,
  },
  secondaryBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: COLORS.primaryLight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  dangerOutlineBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: COLORS.dangerLight,
    borderWidth: 1,
    borderColor: COLORS.dangerBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
  },
  dangerOutlineText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.danger,
  },
  actionForm: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 14,
    gap: 12,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  reasonChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: COLORS.surfaceAlt,
  },
  reasonChipActive: {
    backgroundColor: COLORS.danger,
  },
  reasonChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  reasonChipTextActive: {
    color: COLORS.textWhite,
  },
  reasonInput: {
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  errorText: {
    fontSize: 13,
    color: COLORS.danger,
  },
  modalBtns: {
    flexDirection: 'row',
    gap: 10,
  },
  cancelModalBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelModalText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  confirmModalBtn: {
    flex: 1.5,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmModalText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textWhite,
  },
});
