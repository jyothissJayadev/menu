import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Image,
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
import { BlurTargetView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, SHADOWS, TYPE } from '../theme/colors';
import { useApp } from '../context/AppContext';
import { useToast } from '../context/ToastContext';
import { useScreenBlurTarget } from '../context/BlurTargetContext';
import { Header } from '../components/Header';
import { BookingDateTimeModal } from '../components/BookingDateTimeModal';
import { LiquidGlassSurface } from '../components/LiquidGlassSurface';
import { PressableScale } from '../components/PressableScale';
import { resolveMediaUrl, saveBatch } from '../services/api';

const stages = ['pending', 'cooking', 'stock', 'history'];
const STAGE_TITLES = {
  pending: 'To Make',
  cooking: 'Preparing',
  stock: 'Ready',
  history: 'History',
};
const title = value => STAGE_TITLES[value] || (value[0].toUpperCase() + value.slice(1));
const label = b => [b.name, b.variant].filter(Boolean).join(' · ');
const count = (b, stage) => {
  if (stage === 'history') return 1;
  if (typeof b[stage] === 'number') return b[stage];
  const stock = stage === 'stock';
  const allocations = stock ? b.reserved : b[stage];
  return Object.values(allocations).reduce((sum, n) => sum + n, stock ? b.available : 0);
};
const stamp = date => new Date(date).toLocaleString('en-IN', {
  day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
});
const historyTimestamp = b => b.history?.[b.history.length - 1]?.at || b.createdAt;
const getDateLayerMeta = (dateValue) => {
  const dt = new Date(dateValue);
  if (Number.isNaN(dt.getTime())) {
    return { key: 'unknown', title: 'Earlier', sortTs: 0 };
  }
  const dayStart = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((todayStart.getTime() - dayStart.getTime()) / 86400000);
  const formattedDate = dt.toLocaleDateString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric',
  });
  let layerTitle;
  if (diffDays === 0) {
    layerTitle = `Today · ${formattedDate}`;
  } else if (diffDays === 1) {
    layerTitle = `Yesterday · ${formattedDate}`;
  } else {
    const weekday = dt.toLocaleDateString('en-IN', { weekday: 'short' });
    layerTitle = `${weekday} · ${formattedDate}`;
  }
  const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  return { key, title: layerTitle, sortTs: dayStart.getTime() };
};
const formatOrderNumber = (orderNo, order) => {
  const raw = order?.orderNumber || (orderNo ? String(orderNo).replace(/^ORD-/i, '') : '');
  return raw ? `#${raw}` : '';
};
const formatElapsed = (dateValue, nowMs = Date.now()) => {
  const ts = new Date(dateValue).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffMins = Math.max(0, Math.floor((nowMs - ts) / 60000));
  if (diffMins < 1) return 'Just now';
  if (diffMins === 1) return '1 min';
  if (diffMins < 60) return `${diffMins} mins`;
  const hours = Math.floor(diffMins / 60);
  if (hours < 24) return `${hours} hr${hours === 1 ? '' : 's'}`;
  return `${Math.floor(hours / 24)}d`;
};

function CakeThumb({ uri, size = 56, radius = 14 }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [uri]);

  const showImage = Boolean(uri) && !failed;
  return (
    <View style={[s.thumbBox, { width: size, height: size, borderRadius: radius }]}>
      {showImage ? (
        <Image
          source={{ uri }}
          style={s.thumbImg}
          resizeMode="cover"
          onError={() => setFailed(true)}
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

function RequestForm({ submit, busy }) {
  const { items, batches } = useApp();
  const [customer, setCustomer] = useState(false);
  const [choice, setChoice] = useState(null);
  const [query, setQuery] = useState('');
  const [qty, setQty] = useState('1');
  const [due, setDue] = useState('');
  const [picker, setPicker] = useState(false);
  const [requestId] = useState(() => Date.now() + '-' + Math.random().toString(36).slice(2));
  const itemById = useMemo(
    () => new Map(items.map(item => [String(item._id), item])),
    [items],
  );
  const options = customer ? batches.filter(b => b.orderId && b.pending && !b.requestId)
    : items.flatMap(item => (item.variants?.length ? item.variants : [{ weight: '' }])
      .map(v => ({
        name: item.name,
        itemId: item._id,
        variant: v.weight,
        image: item.image || item.imageUrls?.[0],
      })));
  const matches = options.filter(b => [b.orderNo, label(b)].join(' ').toLowerCase().includes(query.toLowerCase()));
  const optionImageUri = entry => {
    const item = itemById.get(String(entry?.itemId));
    return resolveMediaUrl(entry?.image || item?.image || item?.imageUrls?.[0]);
  };
  return (
    <View style={s.form}>
      <View style={s.wrap}>
        {[false, true].map(value => (
          <Button key={String(value)} active={customer === value} onPress={() => {
            setCustomer(value); setChoice(null); setQuery('');
          }}>{value ? 'Customer Order' : 'Display Stock'}</Button>
        ))}
      </View>
      {customer && <Text style={s.meta}>Choose an automatic request to schedule all or part of its pending quantity.</Text>}
      <TextInput placeholder={customer ? 'Find order or cake' : 'Find a menu cake'} style={s.input}
        value={query} onChangeText={v => { setQuery(v); setChoice(null); }} />
      {choice ? (
        <PressableScale onPress={() => setChoice(null)} style={s.selectedChoiceCard} haptic="selection">
          <CakeThumb uri={optionImageUri(choice)} size={42} radius={10} />
          <View style={{ flex: 1 }}>
            <Text style={s.name} numberOfLines={1}>{[choice.orderNo, label(choice)].filter(Boolean).join(' · ')}</Text>
            <Text style={s.meta}>Tap to change cake</Text>
          </View>
          <Ionicons name="swap-horizontal" size={18} color={COLORS.primary} />
        </PressableScale>
      ) : (
        <ScrollView nestedScrollEnabled style={{ maxHeight: 210 }} keyboardShouldPersistTaps="handled">
          {matches.map(b => (
            <Pressable key={b._id || JSON.stringify([b.itemId, b.variant])} style={[s.option, s.optionRow]}
              onPress={() => setChoice(b)} accessibilityRole="button">
              <CakeThumb uri={optionImageUri(b)} size={42} radius={10} />
              <View style={{ flex: 1 }}>
                <Text style={s.name}>{label(b)}</Text>
                {customer && <Text style={s.meta}>{b.orderNo} · {b.pending} pending · {b.pickup}</Text>}
              </View>
            </Pressable>
          ))}
          {!matches.length && <Text style={s.meta}>No matching {customer ? 'pending requests' : 'cakes'}</Text>}
        </ScrollView>
      )}
      <View style={s.row}>
        <Text style={s.name}>Quantity</Text>
        <TextInput accessibilityLabel="Request quantity" style={s.qty} value={qty} keyboardType="number-pad" onChangeText={setQty} />
      </View>
      <Button onPress={() => setPicker(true)}>{due || 'Set completion time (optional)'}</Button>
      {due && <Button onPress={() => setDue('')}>Remove completion time</Button>}
      <Button active disabled={busy || !choice || !/^[1-9]\d*$/.test(qty) || (customer && +qty > choice.pending)}
        onPress={() => submit({
          itemId: choice.itemId, variant: choice.variant, orderId: choice.orderId,
          qty: +qty, due: due || null, purpose: customer ? 'customer' : 'display', requestId,
        })}>{customer ? 'Schedule request' : 'Request display stock'}</Button>
      <BookingDateTimeModal visible={picker} onClose={() => setPicker(false)}
        onConfirm={(date, time) => { setDue(date + ' ' + time); setPicker(false); }} />
    </View>
  );
}

function Ticket({ batch: b, stage, busy, order, imageUri, lastSync, onOpenActivity, onOpenAction }) {
  const n = count(b, stage);
  const editable = stage === 'pending' || stage === 'cooking';
  const orderLabel = formatOrderNumber(b.orderNo, order);
  const createdAgo = formatElapsed(b.createdAt, lastSync);

  const isHistory = stage === 'history';
  const historyAt = isHistory ? historyTimestamp(b) : null;
  const timeText = isHistory
    ? (historyAt ? stamp(historyAt) : '')
    : createdAgo;

  return (
    <View style={s.ticket}>
      <View style={s.ticketHeader}>
        <CakeThumb uri={imageUri} size={60} radius={14} />
        <View style={{ flex: 1, gap: 6 }}>
          <View style={s.row}>
            <Text style={[s.name, { flex: 1 }]}>{label(b)}</Text>
            <Text style={s.amount}>×{isHistory ? b.quantity : n}</Text>
          </View>

          <View style={s.metaRow}>
            {orderLabel ? (
              <View style={s.orderIdPill}>
                <Text style={s.orderIdPillText}>{orderLabel}</Text>
              </View>
            ) : null}

            {timeText ? (
              <View style={s.createdWrap}>
                <Ionicons name="time-outline" size={13} color={COLORS.textSecondary} />
                <Text style={s.createdText}>{timeText}</Text>
              </View>
            ) : null}

            <PressableScale
              onPress={() => onOpenActivity(b, order)}
              haptic="selection"
              containerStyle={{ marginLeft: 'auto' }}
              style={s.activityIconBtn}
              accessibilityLabel="View batch activity"
            >
              <Ionicons name="document-text-outline" size={16} color={COLORS.primary} />
            </PressableScale>
          </View>
        </View>
      </View>

      {editable && (b.due || b.pickup) && <Text style={s.deadline}>Due {b.due || b.pickup}</Text>}
      {editable && !!order?.notes && <Text style={s.meta}>{order.notes}</Text>}

      {stage === 'stock' && (
        <View style={s.stock}>
          {b.available > 0 && (
            <Text style={[s.stockLine, s.available]}>Available ×{b.available}</Text>
          )}
          {Object.entries(b.reserved).map(([id, units]) => (
            <Text key={id} style={[s.stockLine, s.reserved]}>
              Reserved ×{units} · Order {formatOrderNumber(b.orderNumbers[id]) || b.orderNumbers[id]}
            </Text>
          ))}
        </View>
      )}

      {editable && (
        <Button
          active
          disabled={busy}
          onPress={() => onOpenAction(b, order, n)}
          style={s.singleActionBtn}
        >
          {stage === 'pending' ? 'Start cooking' : 'Finish'}
        </Button>
      )}
    </View>
  );
}

export const KitchenScreen = () => {
  const { items, orders, batches, refreshBoard, loading, lastSync } = useApp();
  const { showToast } = useToast();
  const blurTargetRef = useScreenBlurTarget();
  const insets = useSafeAreaInsets();
  const [stage, setStage] = useState('pending');
  const [form, setForm] = useState(false);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [activityModal, setActivityModal] = useState(null); // { batch, order }
  const [actionModal, setActionModal] = useState(null); // { batch, order, maxQty }
  const [actionQty, setActionQty] = useState('1');
  const saving = useRef(false);

  const byId = useMemo(() => new Map(orders.map(o => [o._id, o])), [orders]);
  const itemById = useMemo(() => new Map(items.map(i => [String(i._id), i])), [items]);
  const getBatchImageUri = (b) => {
    const item = itemById.get(String(b?.itemId));
    return resolveMediaUrl(b?.image || item?.image || item?.imageUrls?.[0]);
  };
  const rows = useMemo(() => {
    const filtered = batches.filter(b => count(b, stage) && [
      label(b), b.orderNo, ...Object.values(b.orderNumbers || {}),
    ].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
    if (stage === 'pending' || stage === 'cooking') filtered.reverse();
    return filtered;
  }, [batches, query, stage]);

  const historySections = useMemo(() => {
    if (stage !== 'history') return [];
    const groups = new Map();
    const sorted = [...rows].sort((a, b) => {
      const ta = new Date(historyTimestamp(a)).getTime() || 0;
      const tb = new Date(historyTimestamp(b)).getTime() || 0;
      return tb - ta;
    });
    for (const batch of sorted) {
      const meta = getDateLayerMeta(historyTimestamp(batch));
      if (!groups.has(meta.key)) {
        groups.set(meta.key, {
          key: meta.key,
          title: meta.title,
          sortTs: meta.sortTs,
          data: [],
        });
      }
      groups.get(meta.key).data.push(batch);
    }
    return Array.from(groups.values()).sort((a, b) => b.sortTs - a.sortTs);
  }, [rows, stage]);

  const submit = async (data, id) => {
    if (saving.current) return false;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      await saveBatch(data, id);
      if (!id) {
        setForm(false);
        setStage('pending');
        setQuery('');
        showToast(data.purpose === 'customer' ? 'Kitchen request scheduled' : 'Display stock requested');
      } else if (data.stage === 'pending') {
        showToast(`Started cooking ×${data.qty}`);
      } else if (data.stage === 'cooking') {
        showToast(`Finished ×${data.qty}`);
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

  const openActionModal = (batch, order, maxQty) => {
    setActionQty('1');
    setActionModal({ batch, order, maxQty });
  };

  const adjustActionQty = (delta) => {
    if (!actionModal) return;
    const current = parseInt(actionQty, 10) || 1;
    const next = Math.max(1, Math.min(actionModal.maxQty, current + delta));
    setActionQty(String(next));
  };

  const confirmActionModal = async () => {
    if (!actionModal) return;
    const parsed = parseInt(actionQty, 10);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > actionModal.maxQty) return;
    const { batch } = actionModal;
    const ok = await submit({ stage, qty: parsed, revision: batch.revision }, batch._id);
    if (ok) {
      setActionModal(null);
    }
  };

  const actionOrderLabel = actionModal
    ? formatOrderNumber(actionModal.batch.orderNo, actionModal.order)
    : '';
  const activityOrderLabel = activityModal
    ? formatOrderNumber(activityModal.batch.orderNo, activityModal.order)
    : '';
  const parsedActionQty = parseInt(actionQty, 10);
  const canConfirmAction =
    Boolean(actionModal) &&
    !busy &&
    /^[1-9]\d*$/.test(actionQty) &&
    parsedActionQty <= actionModal.maxQty;

  return (
    <View style={s.screen}>
      <View pointerEvents="none" style={s.ambientTop} />
      <View pointerEvents="none" style={s.ambientBottom} />

      <Header />
      <View style={s.top}>
        <Text style={s.heading}>{form ? 'New request' : 'Kitchen'}</Text>
        <Button active={!form} disabled={busy} onPress={() => { setForm(!form); setError(''); }}>
          {form ? 'Close' : '+ Request'}
        </Button>
      </View>
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      <BlurTargetView ref={blurTargetRef} style={{ flex: 1 }}>
        {form ? (
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 120 }}>
            <RequestForm submit={submit} busy={busy} />
          </ScrollView>
        ) : (
          <>
            <View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tabs}>
                {stages.map(tab => {
                  const isActive = stage === tab;
                  const tabCount = batches.reduce((sum, b) => sum + count(b, tab), 0);
                  return (
                    <PressableScale
                      key={tab}
                      onPress={() => { setStage(tab); setError(''); }}
                      haptic="selection"
                      accessibilityRole="tab"
                      accessibilityState={{ selected: isActive }}
                    >
                      <LiquidGlassSurface
                        radius={20}
                        intensity={isActive ? 74 : 58}
                        tone={isActive ? 'dark' : 'light'}
                        blurTarget={null}
                        elevated={!isActive}
                        contentStyle={s.tabChipInner}
                      >
                        <Text style={[s.buttonLabel, isActive && { color: COLORS.textWhite }]}>
                          {title(tab)} {tabCount}
                        </Text>
                      </LiquidGlassSurface>
                    </PressableScale>
                  );
                })}
              </ScrollView>
            </View>
            <View style={{ paddingHorizontal: 18, marginBottom: 12 }}>
              <LiquidGlassSurface
                radius={20}
                intensity={62}
                tone="light"
                blurTarget={null}
                contentStyle={s.searchGlassInner}
              >
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Search cake, weight or order number"
                  placeholderTextColor={COLORS.textLight}
                  style={s.searchGlassInput}
                />
              </LiquidGlassSurface>
            </View>
            {stage === 'history' ? (
              <SectionList
                sections={historySections}
                keyExtractor={b => b._id + '-' + b.revision}
                contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: insets.bottom + 120 }}
                keyboardShouldPersistTaps="handled"
                stickySectionHeadersEnabled={false}
                renderSectionHeader={({ section }) => (
                  <View style={s.dateLayerHeader}>
                    <View style={s.dateLayerLeft}>
                      <Ionicons name="calendar-outline" size={14} color={COLORS.primaryDark} />
                      <Text style={s.dateLayerTitle}>{section.title}</Text>
                    </View>
                    <View style={s.dateLayerCountPill}>
                      <Text style={s.dateLayerCountText}>
                        {section.data.length} {section.data.length === 1 ? 'batch' : 'batches'}
                      </Text>
                    </View>
                  </View>
                )}
                renderItem={({ item }) => (
                  <Ticket
                    batch={item}
                    stage={stage}
                    busy={busy}
                    order={byId.get(item.orderId)}
                    imageUri={getBatchImageUri(item)}
                    lastSync={lastSync}
                    onOpenActivity={(batch, order) => setActivityModal({ batch, order })}
                    onOpenAction={openActionModal}
                  />
                )}
                ListEmptyComponent={
                  <Text style={s.empty}>
                    {loading
                      ? 'Syncing kitchen…'
                      : query
                      ? 'No matching cakes'
                      : 'No production history yet'}
                  </Text>
                }
              />
            ) : (
              <FlatList
                key={stage}
                data={rows}
                keyExtractor={b => b._id + '-' + b.revision}
                contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: insets.bottom + 120 }}
                keyboardShouldPersistTaps="handled"
                renderItem={({ item }) => (
                  <Ticket
                    batch={item}
                    stage={stage}
                    busy={busy}
                    order={byId.get(item.orderId)}
                    imageUri={getBatchImageUri(item)}
                    lastSync={lastSync}
                    onOpenActivity={(batch, order) => setActivityModal({ batch, order })}
                    onOpenAction={openActionModal}
                  />
                )}
                ListEmptyComponent={
                  <Text style={s.empty}>
                    {loading
                      ? 'Syncing kitchen…'
                      : query
                      ? 'No matching cakes'
                      : ({
                          pending: 'No cakes waiting to be prepared',
                          cooking: 'No cakes in preparation',
                          stock: 'Ready cakes will appear here.',
                        })[stage]}
                  </Text>
                }
              />
            )}
          </>
        )}
      </BlurTargetView>

      {/* Activity Modal Overlay */}
      <Modal
        visible={Boolean(activityModal)}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setActivityModal(null)}
      >
        <View style={s.modalOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setActivityModal(null)}
            accessibilityLabel="Close activity"
          />
          <View style={s.modalCard}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>Batch Activity</Text>
              <PressableScale
                onPress={() => setActivityModal(null)}
                style={s.modalCloseBtn}
                accessibilityLabel="Close activity modal"
              >
                <Ionicons name="close" size={18} color={COLORS.textPrimary} />
              </PressableScale>
            </View>

            {activityModal && (
              <>
                <View style={s.modalItemMeta}>
                  <CakeThumb uri={getBatchImageUri(activityModal.batch)} size={48} radius={12} />
                  <View style={{ flex: 1, gap: 6 }}>
                    <Text style={s.modalCakeName}>{label(activityModal.batch)}</Text>
                    <View style={s.modalBadgesRow}>
                      {activityOrderLabel ? (
                        <View style={s.orderIdPill}>
                          <Text style={s.orderIdPillText}>{activityOrderLabel}</Text>
                        </View>
                      ) : null}
                      <View style={s.createdWrap}>
                        <Ionicons name="time-outline" size={13} color={COLORS.textSecondary} />
                        <Text style={s.createdText}>
                          {formatElapsed(activityModal.batch.createdAt, lastSync)}
                        </Text>
                      </View>
                    </View>
                  </View>
                </View>

                <ScrollView style={s.activityScroll} showsVerticalScrollIndicator={false}>
                  {(activityModal.batch.history || []).length === 0 ? (
                    <Text style={s.meta}>No activity recorded yet.</Text>
                  ) : (
                    activityModal.batch.history.map((e, index) => (
                      <View key={index} style={[s.event, s.activityEventItem]}>
                        <Text style={s.activityAction}>
                          {[e.action, e.qty && '×' + e.qty, formatOrderNumber(e.orderNo)]
                            .filter(Boolean)
                            .join(' · ')}
                        </Text>
                        <Text style={s.meta}>{stamp(e.at)} · {e.by}</Text>
                      </View>
                    ))
                  )}
                </ScrollView>

                <PressableScale
                  style={s.modalPrimaryBtn}
                  onPress={() => setActivityModal(null)}
                  haptic="selection"
                >
                  <Text style={s.modalPrimaryBtnText}>Close</Text>
                </PressableScale>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* Start Cooking / Finish Quantity Modal Overlay */}
      <Modal
        visible={Boolean(actionModal)}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => !busy && setActionModal(null)}
      >
        <KeyboardAvoidingView
          style={s.modalOverlay}
          behavior="padding"
          enabled={Platform.OS !== 'web'}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => !busy && setActionModal(null)}
            accessibilityLabel="Cancel batch action"
          />
          <View style={s.modalCard}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>
                {stage === 'pending' ? 'Start Cooking' : 'Finish Batch'}
              </Text>
              <PressableScale
                disabled={busy}
                onPress={() => setActionModal(null)}
                style={s.modalCloseBtn}
                accessibilityLabel="Close quantity modal"
              >
                <Ionicons name="close" size={18} color={COLORS.textPrimary} />
              </PressableScale>
            </View>

            {actionModal && (
              <>
                <View style={s.modalItemMeta}>
                  <CakeThumb uri={getBatchImageUri(actionModal.batch)} size={48} radius={12} />
                  <View style={{ flex: 1, gap: 6 }}>
                    <Text style={s.modalCakeName}>{label(actionModal.batch)}</Text>
                    <View style={s.modalBadgesRow}>
                      {actionOrderLabel ? (
                        <View style={s.orderIdPill}>
                          <Text style={s.orderIdPillText}>{actionOrderLabel}</Text>
                        </View>
                      ) : null}
                      <Text style={s.modalAvailableText}>
                        Available: {actionModal.maxQty}
                      </Text>
                    </View>
                  </View>
                </View>

                <Text style={s.modalPrompt}>
                  {stage === 'pending'
                    ? 'How many would you like to start cooking?'
                    : 'How many cakes are finished?'}
                </Text>

                <View style={s.qtyStepperRow}>
                  <PressableScale
                    style={[s.qtyStepBtn, (parseInt(actionQty, 10) || 1) <= 1 && s.qtyStepBtnDisabled]}
                    disabled={busy || (parseInt(actionQty, 10) || 1) <= 1}
                    onPress={() => adjustActionQty(-1)}
                    haptic="selection"
                    accessibilityLabel="Decrease quantity"
                  >
                    <Ionicons name="remove" size={20} color={COLORS.primaryDark} />
                  </PressableScale>

                  <TextInput
                    accessibilityLabel={'Quantity of ' + label(actionModal.batch)}
                    keyboardType="number-pad"
                    value={actionQty}
                    onChangeText={setActionQty}
                    editable={!busy}
                    style={s.modalQtyInput}
                  />

                  <PressableScale
                    style={[
                      s.qtyStepBtn,
                      (parseInt(actionQty, 10) || 0) >= actionModal.maxQty && s.qtyStepBtnDisabled,
                    ]}
                    disabled={busy || (parseInt(actionQty, 10) || 0) >= actionModal.maxQty}
                    onPress={() => adjustActionQty(1)}
                    haptic="selection"
                    accessibilityLabel="Increase quantity"
                  >
                    <Ionicons name="add" size={20} color={COLORS.primaryDark} />
                  </PressableScale>

                  {actionModal.maxQty > 1 && (
                    <PressableScale
                      containerStyle={{ marginLeft: 'auto' }}
                      style={s.allQtyChip}
                      disabled={busy}
                      onPress={() => setActionQty(String(actionModal.maxQty))}
                      haptic="selection"
                    >
                      <Text style={s.allQtyChipText}>All {actionModal.maxQty}</Text>
                    </PressableScale>
                  )}
                </View>

                <View style={s.modalFooterRow}>
                  <PressableScale
                    style={s.modalCancelBtn}
                    disabled={busy}
                    onPress={() => setActionModal(null)}
                    haptic="selection"
                  >
                    <Text style={s.modalCancelBtnText}>Cancel</Text>
                  </PressableScale>
                  <PressableScale
                    style={[s.modalOkBtn, !canConfirmAction && { opacity: 0.5 }]}
                    disabled={!canConfirmAction}
                    onPress={confirmActionModal}
                    haptic="light"
                  >
                    <Text style={s.modalPrimaryBtnText}>
                      {busy ? 'Saving…' : 'OK'}
                    </Text>
                  </PressableScale>
                </View>
              </>
            )}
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
  row: { ...row, flexWrap: 'wrap' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  top: { ...row, paddingHorizontal: 18, paddingTop: 12 },
  heading: { ...TYPE.title1, color: COLORS.textPrimary },
  tabs: { gap: 8, paddingHorizontal: 18, paddingVertical: 12 },
  tabChipInner: { minHeight: 38, paddingHorizontal: 14, justifyContent: 'center', alignItems: 'center' },
  searchGlassInner: { minHeight: 44, paddingHorizontal: 14, justifyContent: 'center' },
  searchGlassInput: { ...TYPE.body, color: COLORS.textPrimary },
  button: { justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.surfaceAlt,
    minHeight: 44, borderRadius: 16, paddingHorizontal: 13 },
  active: { backgroundColor: COLORS.primary },
  buttonLabel: { ...TYPE.subhead, fontWeight: '600', color: COLORS.primary },
  form: { padding: 18, gap: 14 },
  input,
  qty: { ...input, ...TYPE.headline, textAlign: 'center', width: 66 },
  ticket: { padding: 16, borderRadius: 18, backgroundColor: COLORS.surface, gap: 10, marginBottom: 10, borderWidth: 1, borderColor: COLORS.borderLight, ...SHADOWS.sm },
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
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  orderIdPill: {
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  orderIdPillText: {
    ...TYPE.caption,
    fontWeight: '800',
    color: COLORS.primaryDark,
    ...TYPE.tabular,
  },
  createdWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  createdText: {
    ...TYPE.caption,
    color: COLORS.textSecondary,
    ...TYPE.tabular,
  },
  activityIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  singleActionBtn: {
    width: '100%',
  },
  option: { paddingVertical: 10, borderBottomWidth: 1, borderColor: COLORS.border },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { ...TYPE.headline, color: COLORS.textPrimary },
  amount: { ...TYPE.title2, ...TYPE.tabular, color: COLORS.primary },
  meta: { ...TYPE.footnote, marginTop: 2, color: COLORS.textSecondary },
  stock: { marginTop: 4, gap: 5 },
  stockLine: { ...TYPE.subhead, ...TYPE.tabular, fontWeight: '600', paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, overflow: 'hidden' },
  available: { color: COLORS.success, backgroundColor: COLORS.successLight },
  reserved: { color: COLORS.warning, backgroundColor: COLORS.warningLight },
  deadline: { ...TYPE.subhead, marginTop: 2, color: COLORS.primaryDark },
  event: { borderLeftWidth: 2, borderColor: COLORS.primaryBorderStrong, paddingLeft: 12 },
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
  dateLayerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
  },
  dateLayerTitle: {
    ...TYPE.subhead,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  dateLayerCountPill: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  dateLayerCountText: {
    ...TYPE.caption,
    color: COLORS.textSecondary,
    ...TYPE.tabular,
  },
  empty: { ...TYPE.body, color: COLORS.textSecondary, textAlign: 'center', padding: 32 },
  error: { ...TYPE.body, color: COLORS.danger, paddingHorizontal: 18, marginTop: 8 },
  modalOverlay: {
    flex: 1,
    backgroundColor: COLORS.glass.scrim,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 390,
    backgroundColor: COLORS.surface,
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    ...SHADOWS.lg,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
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
  modalItemMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primarySoft,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    gap: 12,
    marginBottom: 14,
  },
  modalCakeName: {
    ...TYPE.headline,
    color: COLORS.textPrimary,
  },
  modalBadgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  modalAvailableText: {
    ...TYPE.caption,
    color: COLORS.textSecondary,
    ...TYPE.tabular,
  },
  activityScroll: {
    maxHeight: 280,
    marginBottom: 16,
  },
  activityEventItem: {
    marginBottom: 12,
  },
  activityAction: {
    ...TYPE.subhead,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  modalPrompt: {
    ...TYPE.subhead,
    color: COLORS.textSecondary,
    marginBottom: 12,
  },
  qtyStepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 20,
  },
  qtyStepBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyStepBtnDisabled: {
    opacity: 0.45,
  },
  modalQtyInput: {
    ...input,
    ...TYPE.title3,
    fontWeight: '800',
    textAlign: 'center',
    width: 72,
    ...TYPE.tabular,
  },
  allQtyChip: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  allQtyChipText: {
    ...TYPE.caption,
    fontWeight: '700',
    color: COLORS.primaryDark,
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
  modalPrimaryBtn: {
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
