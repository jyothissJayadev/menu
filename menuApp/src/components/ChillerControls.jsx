import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, SHADOWS, TYPE } from '../theme/colors';
import { useApp } from '../context/AppContext';
import { useToast } from '../context/ToastContext';
import { transferRows } from '../productionBoard';
import { resolveMediaUrl, transferStock } from '../services/api';
import { ChillerAuditSheet } from './ChillerAuditSheet';

const names = { all: 'All', main: 'Main', new: 'New' };

export function ActiveShopSelector() {
  const { shop, changeShop, savingShop } = useApp();
  const [open, setOpen] = useState(false);

  const handleSelect = (id) => {
    setOpen(false);
    changeShop(id);
  };

  return (
    <View style={s.dropdownWrap}>
      <Pressable
        disabled={savingShop}
        accessibilityRole="button"
        accessibilityState={{ expanded: open, disabled: savingShop }}
        accessibilityLabel={`Active shop, ${names[shop] || shop}`}
        onPress={() => setOpen((prev) => !prev)}
        style={[s.dropdownTrigger, open && s.dropdownTriggerOpen, savingShop && s.dim]}
      >
        <View style={s.dropdownLeft}>
          <Ionicons name="storefront-outline" size={18} color={COLORS.primaryDark} />
          <Text style={s.dropdownValue}>{names[shop] || shop}</Text>
        </View>
        {savingShop ? (
          <ActivityIndicator size="small" color={COLORS.primary} />
        ) : (
          <Ionicons
            name={open ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={COLORS.primaryDark}
          />
        )}
      </Pressable>

      {open && (
        <View style={s.dropdownMenu}>
          {['main', 'new'].map((id, index) => {
            const selected = shop === id;
            return (
              <Pressable
                key={id}
                accessibilityRole="menuitem"
                accessibilityState={{ selected }}
                onPress={() => handleSelect(id)}
                style={[
                  s.dropdownOption,
                  index > 0 && s.dropdownOptionBorder,
                  selected && s.dropdownOptionActive,
                ]}
              >
                <Text style={[s.dropdownOptionText, selected && s.dropdownOptionTextActive]}>
                  {names[id]}
                </Text>
                {selected && <Ionicons name="checkmark" size={18} color={COLORS.primary} />}
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

export function ShopSelector({ value, onChange, counts, children, includeAll = false, disabled = false }) {
  return (
    <View style={s.row}>
      {(includeAll ? Object.keys(names) : ['main', 'new']).map(id => (
        <Pressable disabled={disabled} key={id} accessibilityRole="radio" accessibilityState={{ selected: value === id }}
          onPress={() => onChange(id)} style={[s.button, value === id && s.active]}>
          <Text style={[s.text, value === id && s.white]}>{names[id]}{counts && ' · ' + counts[id]}</Text>
        </Pressable>
      ))}
      {children}
    </View>
  );
}

function TransferThumb({ uri }) {
  const [failedUri, setFailedUri] = useState(null);
  const showImage = Boolean(uri) && failedUri !== uri;
  return (
    <View style={s.thumbBox}>
      {showImage ? (
        <Image
          source={{ uri }}
          style={s.thumbImg}
          resizeMode="cover"
          onError={() => setFailedUri(uri)}
        />
      ) : (
        <View style={s.thumbFallback}>
          <Ionicons name="gift-outline" size={20} color={COLORS.primary} />
        </View>
      )}
    </View>
  );
}

export function ChillerControls({ rows, shop, setShop }) {
  const { batches, items, boardRevision, shop: activeShop, refreshBoard } = useApp();
  const [open, setOpen] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const { showToast } = useToast();
  const counts = { main: 0, new: 0 };
  for (const r of rows) counts[r.batch.location || 'main'] += r.qty;
  const transferable = useMemo(() => transferRows(batches), [batches]);
  const anyAvailable = transferable.length > 0;
  const canAudit = shop === activeShop;

  const handleAuditPress = () => {
    if (!canAudit) {
      showToast(`Switch active shop to ${names[shop]} in Account to count stock.`, 'error');
      return;
    }
    setAuditOpen(true);
  };

  return (
    <View style={s.controlsWrap}>
      <View style={s.barRow}>
        <View style={s.shopTrack} accessibilityRole="radiogroup" accessibilityLabel="Select chiller shop">
          {['main', 'new'].map(id => {
            const selected = shop === id;
            return (
              <Pressable
                key={id}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                onPress={() => setShop(id)}
                style={[s.shopSegment, selected && s.shopSegmentActive]}
              >
                <Text style={[s.shopSegmentText, selected && s.shopSegmentTextActive]}>
                  {names[id]}
                </Text>
                <Text style={[s.shopCountText, selected && s.shopCountTextActive]}>
                  {counts[id]}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Pressable
          disabled={!anyAvailable}
          onPress={() => setOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Move cakes between Main and New"
          style={[s.actionPill, !anyAvailable && s.dim]}
        >
          <Ionicons name="swap-horizontal" size={16} color={COLORS.primaryDark} />
          <Text style={s.actionPillText}>Move</Text>
        </Pressable>

        <Pressable
          onPress={handleAuditPress}
          accessibilityRole="button"
          accessibilityLabel={`Count ${names[shop]} chiller`}
          style={[s.actionPill, !canAudit && s.dim]}
        >
          <Ionicons name="clipboard-outline" size={16} color={COLORS.primaryDark} />
          <Text style={s.actionPillText}>Count</Text>
        </Pressable>
      </View>

      {open && (
        <TransferSheet
          batches={transferable}
          items={items}
          close={() => setOpen(false)}
          refresh={refreshBoard}
          notify={showToast}
        />
      )}
      {auditOpen && (
        <ChillerAuditSheet
          shop={shop}
          batches={batches}
          items={items}
          baseRevision={boardRevision}
          close={() => setAuditOpen(false)}
          refresh={refreshBoard}
          notify={showToast}
        />
      )}
    </View>
  );
}

function TransferSheet({ batches, items, close, refresh, notify }) {
  const [source, setSource] = useState('main');
  const [qty, setQty] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const insets = useSafeAreaInsets();
  const target = source === 'main' ? 'new' : 'main';

  const itemById = useMemo(
    () => new Map((items || []).map(i => [String(i._id), i])),
    [items]
  );

  const sourceBatches = useMemo(
    () =>
      batches
        .filter(b => (b.location || 'main') === source)
        .sort(
          (a, b) =>
            String(a.name || '').localeCompare(String(b.name || '')) ||
            String(a.variant || '').localeCompare(String(b.variant || '')) ||
            String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
        ),
    [batches, source]
  );

  const selected = sourceBatches.filter(b => qty[b.rowKey]);
  const total = selected.reduce((sum, b) => sum + qty[b.rowKey], 0);

  const toggleDirection = () => {
    if (busy) return;
    setSource(prev => (prev === 'main' ? 'new' : 'main'));
    setQty({});
    setError('');
  };

  async function submit() {
    if (busy || !total) return;
    setBusy(true);
    setError('');
    try {
      await transferStock(source, selected.map(b => ({ batchId: b._id, orderId: b.reservation, revision: b.revision, qty: qty[b.rowKey] })));
    } catch (e) {
      setError(e.message || 'Could not transfer stock.');
      setBusy(false);
      await refresh();
      return;
    }
    close();
    notify(`Moved ${total} ${total === 1 ? 'cake' : 'cakes'} to ${names[target]}`);
    await refresh();
  }

  return (
    <Modal transparent animationType="slide" onRequestClose={() => !busy && close()}>
      <View style={s.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => !busy && close()} />
        <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 12) + 4 }]}>
          <View style={s.handle} />

          {/* Header */}
          <View style={s.sheetHeader}>
            <View style={{ flex: 1 }}>
              <Text style={s.title}>Transfer stock</Text>
              <Text style={s.note}>Oldest ready cakes move first within each batch.</Text>
            </View>
            <Pressable
              disabled={busy}
              hitSlop={10}
              onPress={close}
              style={s.closeIconBtn}
              accessibilityLabel="Close transfer sheet"
            >
              <Ionicons name="close" size={20} color={COLORS.textSecondary} />
            </Pressable>
          </View>

          {/* Direction Switcher (defaults to Main -> New) */}
          <Pressable
            disabled={busy}
            onPress={toggleDirection}
            accessibilityRole="button"
            accessibilityLabel={`Transfer direction ${names[source]} to ${names[target]}. Tap to switch.`}
            style={s.directionCard}
          >
            <View style={s.directionShop}>
              <Text style={s.directionRole}>From</Text>
              <Text style={s.directionName}>{names[source]}</Text>
            </View>
            <View style={s.swapPill}>
              <Ionicons name="swap-horizontal" size={18} color={COLORS.textWhite} />
              <Text style={s.swapPillText}>Switch</Text>
            </View>
            <View style={[s.directionShop, { alignItems: 'flex-end' }]}>
              <Text style={s.directionRole}>To</Text>
              <Text style={s.directionName}>{names[target]}</Text>
            </View>
          </Pressable>

          {/* Cake List */}
          <ScrollView
            style={s.listScroll}
            contentContainerStyle={s.listContent}
            showsVerticalScrollIndicator={false}
          >
            {sourceBatches.length === 0 ? (
              <View style={s.emptyBox}>
                <Ionicons name="snow-outline" size={28} color={COLORS.textLight} />
                <Text style={s.emptyTitle}>No available cakes in {names[source]}</Text>
                <Pressable onPress={toggleDirection} style={s.emptySwitchBtn}>
                  <Text style={s.emptySwitchText}>Switch to {names[target]} → {names[source]}</Text>
                </Pressable>
              </View>
            ) : (
              sourceBatches.map(b => {
                const n = qty[b.rowKey] || 0;
                const item = itemById.get(String(b.itemId));
                const imageUri = resolveMediaUrl(b.image || item?.image || item?.imageUrls?.[0]);
                const cakeLabel = [b.name, b.variant, b.reservationNo].filter(Boolean).join(' · ');
                const dateText = b.createdAt
                  ? new Date(b.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
                  : '';
                const minusDisabled = busy || n <= 0;
                const plusDisabled = busy || n >= b.limit;
                return (
                  <View key={b.rowKey} style={[s.cakeRow, n > 0 && s.cakeRowSelected]}>
                    <TransferThumb uri={imageUri} />
                    <View style={s.cakeInfo}>
                      <Text style={s.cakeName} numberOfLines={1}>{b.name}</Text>
                      {!!b.reservation && <Text style={s.cakeAvail}>{b.reservationNo} · New pickup</Text>}
                      <View style={s.cakeMetaRow}>
                        {!!b.variant && (
                          <View style={s.variantPill}>
                            <Text style={s.variantPillText}>{b.variant}</Text>
                          </View>
                        )}
                        <Text style={s.cakeAvail}>
                          {b.limit} {b.reservation ? 'reserved' : 'live'}{dateText ? ` · ${dateText}` : ''}
                        </Text>
                      </View>
                    </View>
                    <View style={s.stepper}>
                      <Pressable
                        disabled={minusDisabled}
                        accessibilityLabel={`Remove 1 ${cakeLabel}`}
                        style={[s.stepBtn, minusDisabled && s.dim]}
                        onPress={() => setQty(prev => ({ ...prev, [b.rowKey]: Math.max(0, (prev[b.rowKey] || 0) - 1) }))}
                      >
                        <Ionicons name="remove" size={18} color={COLORS.primaryDark} />
                      </Pressable>
                      <Text style={[s.stepCount, n > 0 && s.stepCountActive]}>{n}</Text>
                      <Pressable
                        disabled={plusDisabled}
                        accessibilityLabel={`Add 1 ${cakeLabel}`}
                        style={[s.stepBtn, n > 0 && !plusDisabled && s.stepBtnPrimary, plusDisabled && s.dim]}
                        onPress={() => setQty(prev => ({ ...prev, [b.rowKey]: Math.min(b.limit, (prev[b.rowKey] || 0) + 1) }))}
                      >
                        <Ionicons
                          name="add"
                          size={18}
                          color={n > 0 && !plusDisabled ? COLORS.textWhite : COLORS.primaryDark}
                        />
                      </Pressable>
                    </View>
                  </View>
                );
              })
            )}
          </ScrollView>

          {!!error && (
            <View style={s.errorBox}>
              <Ionicons name="alert-circle-outline" size={16} color={COLORS.danger} />
              <Text style={s.errorText}>{error}</Text>
            </View>
          )}

          <Pressable
            disabled={!total || busy}
            style={[s.submitBtn, (!total || busy) && s.dim]}
            onPress={submit}
          >
            {busy ? (
              <ActivityIndicator size="small" color={COLORS.textWhite} />
            ) : (
              <Text style={s.submitText}>
                {total > 0
                  ? `Transfer ${total} ${total === 1 ? 'cake' : 'cakes'} to ${names[target]}`
                  : `Select cakes to transfer`}
              </Text>
            )}
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: 6, paddingHorizontal: 14, paddingVertical: 6 },
  button: { flex: 1, backgroundColor: '#EDF0F4', borderRadius: 18, minHeight: 40, justifyContent: 'center', alignItems: 'center' },
  active: { backgroundColor: COLORS.primaryDark },
  text: { color: COLORS.primaryDark, fontWeight: '600', fontSize: 14 },
  white: { color: '#fff' },
  dim: { opacity: 0.4 },
  overlay: { flex: 1, backgroundColor: 'rgba(18, 10, 32, 0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: COLORS.background,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    maxHeight: '88%',
    paddingHorizontal: 16,
    paddingTop: 10,
    gap: 12,
    ...SHADOWS.lg,
  },
  handle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.border,
    marginBottom: 2,
  },
  controlsWrap: {
    paddingHorizontal: 14,
    paddingTop: 2,
    paddingBottom: 6,
  },
  barRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  shopTrack: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 16,
    padding: 3,
    gap: 3,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  shopSegment: {
    flex: 1,
    minHeight: 36,
    borderRadius: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 8,
  },
  shopSegmentActive: {
    backgroundColor: COLORS.surface,
    ...SHADOWS.sm,
  },
  shopSegmentText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  shopSegmentTextActive: {
    color: COLORS.primaryDark,
    fontWeight: '700',
  },
  shopCountText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textLight,
    ...TYPE.tabular,
  },
  shopCountTextActive: {
    color: COLORS.primary,
    fontWeight: '800',
  },
  actionPill: {
    minHeight: 42,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    flexShrink: 0,
  },
  actionPillText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  closeIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  directionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
    ...SHADOWS.sm,
  },
  directionShop: {
    flex: 1,
    gap: 1,
  },
  directionRole: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  directionName: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  swapPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.primary,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  swapPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textWhite,
  },
  listScroll: {
    flexGrow: 0,
  },
  listContent: {
    gap: 8,
    paddingBottom: 4,
  },
  cakeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 10,
    gap: 10,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  cakeRowSelected: {
    backgroundColor: COLORS.primarySoft,
    borderColor: COLORS.primaryBorderStrong,
  },
  thumbBox: {
    width: 50,
    height: 50,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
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
  cakeInfo: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  cakeName: {
    ...TYPE.subhead,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  cakeMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  variantPill: {
    backgroundColor: COLORS.primaryLight,
    borderRadius: 7,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  variantPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  cakeAvail: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
    ...TYPE.tabular,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  stepBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  stepBtnPrimary: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primaryDark,
  },
  stepCount: {
    minWidth: 20,
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textSecondary,
    ...TYPE.tabular,
  },
  stepCountActive: {
    color: COLORS.primaryDark,
    fontWeight: '800',
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 28,
    gap: 8,
  },
  emptyTitle: {
    ...TYPE.subhead,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  emptySwitchBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
  },
  emptySwitchText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: COLORS.dangerLight,
    borderWidth: 1,
    borderColor: COLORS.dangerBorder,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.danger,
  },
  submitBtn: {
    minHeight: 48,
    borderRadius: 24,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...SHADOWS.sm,
  },
  submitText: {
    ...TYPE.subhead,
    fontWeight: '700',
    color: COLORS.textWhite,
  },
  title: { color: COLORS.textPrimary, fontSize: 19, fontWeight: '700' },
  note: { color: COLORS.textSecondary, fontSize: 12, lineHeight: 16 },
  dropdownWrap: { paddingHorizontal: 16, gap: 6 },
  dropdownTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 46,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
  },
  dropdownTriggerOpen: {
    borderColor: COLORS.primary,
  },
  dropdownLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dropdownValue: {
    color: COLORS.primaryDark,
    fontSize: 14,
    fontWeight: '700',
  },
  dropdownMenu: {
    borderRadius: 14,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    overflow: 'hidden',
  },
  dropdownOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    paddingHorizontal: 14,
  },
  dropdownOptionBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.borderLight,
  },
  dropdownOptionActive: {
    backgroundColor: COLORS.primarySoft,
  },
  dropdownOptionText: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  dropdownOptionTextActive: {
    color: COLORS.primary,
    fontWeight: '700',
  },
});
