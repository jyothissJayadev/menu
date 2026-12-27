import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { COLORS, SHADOWS, TYPE } from '../theme/colors';
import { resolveMediaUrl, submitChillerAudit } from '../services/api';

const SHOP_NAMES = { main: 'Main', new: 'New' };

const EXTRA_REASONS = [
  'Unlogged transfer',
  'Extra bake',
  'Count error',
];

function AuditThumb({ uri }) {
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

const lineKey = (itemId, variant) => `${itemId}__${variant || ''}`;

export function ChillerAuditSheet({ shop, batches, items, baseRevision, close, refresh, notify }) {
  const insets = useSafeAreaInsets();
  const itemById = useMemo(
    () => new Map((items || []).map(i => [String(i._id), i])),
    [items]
  );

  // Build initial grouped snapshot from current shop chiller
  const [rows, setRows] = useState(() => {
    const grouped = new Map();
    for (const b of batches || []) {
      if ((b.location || 'main') !== shop) continue;
      const avail = Number(b.available || 0);
      const reserved = Object.values(b.reserved || {}).reduce((acc, n) => acc + Number(n || 0), 0);
      if (avail <= 0 && reserved <= 0) continue;
      const variant = b.variant || '';
      const k = lineKey(String(b.itemId), variant);
      if (!grouped.has(k)) {
        grouped.set(k, {
          key: k,
          itemId: String(b.itemId),
          name: b.name || 'Cake',
          variant,
          appQty: 0,
          reservedQty: 0,
          physicalQty: 0,
          reason: '',
          added: false,
        });
      }
      const entry = grouped.get(k);
      entry.appQty += avail;
      entry.reservedQty += reserved;
      entry.physicalQty = entry.appQty;
    }
    return [...grouped.values()].sort(
      (a, b) => a.name.localeCompare(b.name) || a.variant.localeCompare(b.variant)
    );
  });

  const [snapshotRevision] = useState(baseRevision);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');
  const [selectedWeights, setSelectedWeights] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const existingKeys = useMemo(() => new Set(rows.map(r => r.key)), [rows]);

  const pickerCakes = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    const out = [];
    for (const it of items || []) {
      if (q && !String(it.name || '').toLowerCase().includes(q)) continue;
      const variants = Array.isArray(it.variants) && it.variants.length > 0
        ? it.variants
        : [{ weight: '' }];
      const availableVariants = variants
        .map(v => v.weight || '')
        .filter(weight => !existingKeys.has(lineKey(String(it._id), weight)));
      if (!availableVariants.length) continue;
      out.push({
        itemId: String(it._id),
        name: it.name,
        image: it.image || it.imageUrls?.[0] || '',
        variants: availableVariants,
      });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }, [items, pickerQuery, existingKeys]);

  const updateRowQty = (key, nextQty) => {
    const clamped = Math.max(0, Math.min(500, nextQty));
    setError('');
    setRows(prev =>
      prev.map(r => {
        if (r.key !== key) return r;
        return {
          ...r,
          physicalQty: clamped,
          reason: clamped <= r.appQty ? '' : r.reason,
        };
      })
    );
  };

  const updateRowReason = (key, reason) => {
    setError('');
    setRows(prev => prev.map(r => (r.key === key ? { ...r, reason } : r)));
  };

  const addExtraCake = (opt) => {
    Haptics.selectionAsync().catch(() => {});
    setError('');
    setRows(prev => [
      {
        key: opt.key,
        itemId: opt.itemId,
        name: opt.name,
        variant: opt.variant,
        appQty: 0,
        reservedQty: 0,
        physicalQty: 1,
        reason: '',
        added: true,
      },
      ...prev,
    ]);
    setPickerOpen(false);
    setPickerQuery('');
  };

  const removeAddedRow = (key) => {
    setRows(prev => prev.filter(r => r.key !== key));
  };

  const summary = useMemo(() => {
    let matched = 0;
    let missingQty = 0;
    let extraQty = 0;
    let changedCount = 0;
    let missingExtraReasons = 0;
    for (const r of rows) {
      const delta = r.physicalQty - r.appQty;
      if (delta === 0) {
        matched += 1;
      } else {
        changedCount += 1;
        if (delta < 0) missingQty += -delta;
        else {
          extraQty += delta;
          if (!r.reason) missingExtraReasons += 1;
        }
      }
    }
    return { matched, missingQty, extraQty, changedCount, missingExtraReasons };
  }, [rows]);

  const handleSubmit = async () => {
    if (busy) return;
    if (summary.missingExtraReasons > 0) {
      setError(`Choose a reason for each extra cake (${summary.missingExtraReasons} remaining).`);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const payload = {
        shop,
        baseRevision: snapshotRevision >= 0 ? snapshotRevision : undefined,
        lines: rows.map(r => ({
          itemId: r.itemId,
          variant: r.variant,
          physicalQty: r.physicalQty,
          ...(r.physicalQty > r.appQty ? { reason: r.reason } : {}),
        })),
      };
      await submitChillerAudit(payload);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      close();
      notify(
        summary.changedCount === 0
          ? `${SHOP_NAMES[shop]} audit saved (all matched)`
          : `${SHOP_NAMES[shop]} audit saved (${summary.changedCount} updated)`
      );
      await refresh();
    } catch (err) {
      setError(err.message || 'Could not submit audit.');
      setBusy(false);
    }
  };

  return (
    <Modal
      transparent
      animationType="slide"
      onRequestClose={() => {
        if (pickerOpen) setPickerOpen(false);
        else if (!busy) close();
      }}
    >
      <KeyboardAvoidingView
        style={s.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={() => !busy && close()} />
        <View style={[s.sheet, { marginTop: Math.max(insets.top + 12, 32) }]}>
          <View style={s.handle} />

          {/* Header */}
          <View style={s.header}>
            <View style={{ flex: 1 }}>
              <Text style={s.title}>Audit {SHOP_NAMES[shop]} chiller</Text>
              <Text style={s.subtitle}>
                Compare physical cakes with the app. Reserved order cakes are locked.
              </Text>
            </View>
            <Pressable
              disabled={busy}
              hitSlop={10}
              onPress={close}
              style={s.closeBtn}
              accessibilityLabel="Close audit sheet"
            >
              <Ionicons name="close" size={20} color={COLORS.textSecondary} />
            </Pressable>
          </View>

          {/* Add unlisted/missing cake trigger */}
          <View style={s.topActions}>
            <Pressable
              disabled={busy}
              onPress={() => setPickerOpen(true)}
              style={s.addMissingBtn}
              accessibilityRole="button"
            >
              <Ionicons name="add-circle-outline" size={17} color={COLORS.primaryDark} />
              <Text style={s.addMissingText}>Add extra cake not listed</Text>
            </Pressable>
          </View>

          {/* Main Audit Rows */}
          <ScrollView
            style={s.scrollBody}
            contentContainerStyle={s.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {rows.length === 0 ? (
              <View style={s.emptyBox}>
                <Ionicons name="snow-outline" size={30} color={COLORS.textLight} />
                <Text style={s.emptyTitle}>No cakes listed in {SHOP_NAMES[shop]} chiller</Text>
                <Text style={s.subtitle}>Tap &ldquo;Add extra cake not listed&rdquo; if cakes are physically inside.</Text>
              </View>
            ) : (
              rows.map(r => {
                const item = itemById.get(r.itemId);
                const imageUri = resolveMediaUrl(item?.image || item?.imageUrls?.[0]);
                const delta = r.physicalQty - r.appQty;
                return (
                  <View
                    key={r.key}
                    style={[
                      s.rowCard,
                      delta < 0 && s.rowCardMissing,
                      delta > 0 && s.rowCardExtra,
                    ]}
                  >
                    <View style={s.rowTop}>
                      <AuditThumb uri={imageUri} />
                      <View style={s.rowInfo}>
                        <Text style={s.rowName} numberOfLines={1}>{r.name}</Text>
                        <View style={s.rowMetaLine}>
                          {!!r.variant && (
                            <View style={s.variantPill}>
                              <Text style={s.variantPillText}>{r.variant}</Text>
                            </View>
                          )}
                          {r.reservedQty > 0 && (
                            <Text style={s.reservedText}>Booked: {r.reservedQty}</Text>
                          )}
                        </View>
                      </View>

                      <View style={s.stepperWrap}>
                        <View style={s.stepper}>
                          <Pressable
                            disabled={busy || r.physicalQty <= 0}
                            onPress={() => updateRowQty(r.key, r.physicalQty - 1)}
                            style={[s.stepBtn, r.physicalQty <= 0 && s.dim]}
                            accessibilityLabel={`Decrease count for ${r.name}`}
                          >
                            <Ionicons name="remove" size={16} color={COLORS.primaryDark} />
                          </Pressable>
                          <Text style={s.stepValue}>{r.physicalQty} / {r.appQty}</Text>
                          <Pressable
                            disabled={busy || r.physicalQty >= 500}
                            onPress={() => updateRowQty(r.key, r.physicalQty + 1)}
                            style={s.stepBtn}
                            accessibilityLabel={`Increase count for ${r.name}`}
                          >
                            <Ionicons name="add" size={16} color={COLORS.primaryDark} />
                          </Pressable>
                        </View>
                      </View>
                    </View>

                    {/* Variance bar */}
                    <View style={s.varianceRow}>
                      {delta === 0 ? (
                        <View style={s.matchBadge}>
                          <Ionicons name="checkmark-circle" size={13} color={COLORS.success} />
                          <Text style={s.matchBadgeText}>Match</Text>
                        </View>
                      ) : delta < 0 ? (
                        <View style={s.missingBadge}>
                          <Ionicons name="remove-circle" size={13} color={COLORS.danger} />
                          <Text style={s.missingBadgeText}>{delta} Missing</Text>
                        </View>
                      ) : (
                        <View style={s.extraBadge}>
                          <Ionicons name="add-circle" size={13} color={COLORS.warning} />
                          <Text style={s.extraBadgeText}>
                            +{delta} Extra
                          </Text>
                        </View>
                      )}
                      {r.added && (
                        <Pressable onPress={() => removeAddedRow(r.key)} hitSlop={8}>
                          <Text style={s.removeAddedText}>Remove</Text>
                        </Pressable>
                      )}
                    </View>

                    {delta > 0 && (
                      <View style={s.reasonWrap}>
                        <Text style={s.reasonPrompt}>Reason for extra cake</Text>
                        <View style={s.reasonChips}>
                          {EXTRA_REASONS.map(option => {
                            const selected = r.reason === option;
                            return (
                              <Pressable
                                key={option}
                                disabled={busy}
                                onPress={() => updateRowReason(r.key, option)}
                                style={[
                                  s.reasonChip,
                                  selected && s.reasonChipExtra,
                                ]}
                              >
                                <Text
                                  style={[
                                    s.reasonChipText,
                                    selected && s.reasonChipTextActive,
                                  ]}
                                >
                                  {option}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      </View>
                    )}
                  </View>
                );
              })
            )}
          </ScrollView>

          {/* Footer Summary & Submit */}
          <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
            <Text style={s.summaryText}>
              {summary.matched} match
              {summary.missingQty > 0 ? ` · −${summary.missingQty} missing` : ''}
              {summary.extraQty > 0 ? ` · +${summary.extraQty} extra` : ''}
            </Text>

            {!!error && (
              <View style={s.errorBox}>
                <Ionicons name="alert-circle-outline" size={16} color={COLORS.danger} />
                <Text style={s.errorText}>{error}</Text>
              </View>
            )}

            <Pressable
              disabled={busy}
              onPress={handleSubmit}
              style={[s.submitBtn, busy && s.dim]}
            >
              {busy ? (
                <ActivityIndicator size="small" color={COLORS.textWhite} />
              ) : (
                <Text style={s.submitText}>
                  {summary.changedCount === 0
                    ? 'Mark Audit Complete (All Matched)'
                    : `Submit Audit (${summary.changedCount} ${summary.changedCount === 1 ? 'change' : 'changes'})`}
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>

      {/* Extra Cake Picker Overlay */}
      {pickerOpen && (
        <View style={[StyleSheet.absoluteFill, s.pickerOverlayWrap]}>
          <KeyboardAvoidingView
            style={s.overlay}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setPickerOpen(false)}
              accessibilityLabel="Close cake picker"
            />
            <View style={[s.pickerModalSheet, { paddingBottom: Math.max(insets.bottom, 12) }]}>
              <View style={s.handle} />
              <View style={s.header}>
                <View style={{ flex: 1 }}>
                  <Text style={s.title}>Add extra cake</Text>
                  <Text style={s.subtitle}>Select a menu cake to add to {SHOP_NAMES[shop]} chiller.</Text>
                </View>
                <Pressable
                  hitSlop={10}
                  onPress={() => setPickerOpen(false)}
                  style={s.closeBtn}
                  accessibilityLabel="Close add extra cake modal"
                >
                  <Ionicons name="close" size={20} color={COLORS.textSecondary} />
                </Pressable>
              </View>

              <View style={s.pickerSearchBox}>
                <Ionicons name="search" size={16} color={COLORS.textLight} />
                <TextInput
                  style={s.pickerSearchInput}
                  placeholder="Search"
                  placeholderTextColor={COLORS.textLight}
                  value={pickerQuery}
                  onChangeText={setPickerQuery}
                />
                {pickerQuery.length > 0 && (
                  <Pressable onPress={() => setPickerQuery('')} hitSlop={8}>
                    <Ionicons name="close-circle" size={16} color={COLORS.textLight} />
                  </Pressable>
                )}
              </View>

              <ScrollView
                style={s.pickerModalList}
                contentContainerStyle={s.pickerModalContent}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                {pickerCakes.length === 0 ? (
                  <Text style={s.pickerEmpty}>All matching cakes are already in the list.</Text>
                ) : (
                  pickerCakes.map(cake => {
                    const activeWeight = cake.variants.includes(selectedWeights[cake.itemId])
                      ? selectedWeights[cake.itemId]
                      : cake.variants[0];
                    const hasWeights = cake.variants.some(Boolean);
                    return (
                      <View key={cake.itemId} style={s.pickerOptionCard}>
                        <AuditThumb uri={resolveMediaUrl(cake.image)} />
                        <View style={s.pickerOptionInfo}>
                          <Text style={s.pickerOptionName} numberOfLines={1}>
                            {cake.name}
                          </Text>
                          {hasWeights && (
                            <View style={s.pickerWeightsRow}>
                              {cake.variants.map(weight => {
                                const selected = weight === activeWeight;
                                return (
                                  <Pressable
                                    key={weight || 'std'}
                                    onPress={() =>
                                      setSelectedWeights(prev => ({ ...prev, [cake.itemId]: weight }))
                                    }
                                    style={[s.pickerWeightChip, selected && s.pickerWeightChipActive]}
                                  >
                                    <Text
                                      style={[
                                        s.pickerWeightText,
                                        selected && s.pickerWeightTextActive,
                                      ]}
                                    >
                                      {weight || 'Standard'}
                                    </Text>
                                  </Pressable>
                                );
                              })}
                            </View>
                          )}
                        </View>
                        <Pressable
                          onPress={() =>
                            addExtraCake({
                              key: lineKey(cake.itemId, activeWeight),
                              itemId: cake.itemId,
                              name: cake.name,
                              variant: activeWeight,
                            })
                          }
                          style={s.pickerAddCircle}
                          accessibilityRole="button"
                          accessibilityLabel={`Add ${cake.name} ${activeWeight}`}
                        >
                          <Ionicons name="add" size={18} color={COLORS.textWhite} />
                        </Pressable>
                      </View>
                    );
                  })
                )}
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </View>
      )}
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(18, 10, 32, 0.45)', justifyContent: 'flex-end' },
  sheet: {
    flex: 1,
    backgroundColor: COLORS.background,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 14,
    paddingTop: 10,
    gap: 10,
    ...SHADOWS.lg,
  },
  handle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.border,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  title: { color: COLORS.textPrimary, fontSize: 19, fontWeight: '700' },
  subtitle: { color: COLORS.textSecondary, fontSize: 12, lineHeight: 16 },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topActions: {
    flexDirection: 'row',
    gap: 8,
  },
  addMissingBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 14,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  addMissingText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  pickerOverlayWrap: {
    zIndex: 50,
  },
  pickerModalSheet: {
    backgroundColor: COLORS.background,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    maxHeight: '82%',
    paddingHorizontal: 14,
    paddingTop: 10,
    gap: 10,
    ...SHADOWS.lg,
  },
  pickerSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    minHeight: 44,
    borderRadius: 14,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  pickerSearchInput: {
    flex: 1,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  pickerModalList: {
    flexGrow: 0,
  },
  pickerModalContent: {
    gap: 8,
    paddingBottom: 8,
  },
  pickerEmpty: {
    padding: 20,
    textAlign: 'center',
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  pickerOptionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 10,
    gap: 10,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  pickerOptionInfo: {
    flex: 1,
    minWidth: 0,
    gap: 5,
  },
  pickerWeightsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  pickerWeightChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 9,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
  },
  pickerWeightChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primaryDark,
  },
  pickerWeightText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  pickerWeightTextActive: {
    color: COLORS.textWhite,
  },
  pickerOptionName: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  pickerAddCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollBody: { flex: 1 },
  scrollContent: { gap: 8, paddingBottom: 14 },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 32,
    gap: 8,
  },
  emptyTitle: { ...TYPE.subhead, fontWeight: '700', color: COLORS.textSecondary },
  rowCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 10,
    gap: 8,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  rowCardMissing: {
    backgroundColor: '#FFF7F7',
    borderColor: COLORS.dangerBorder,
  },
  rowCardExtra: {
    backgroundColor: '#FFFDF5',
    borderColor: '#F5DFAA',
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  thumbBox: {
    width: 44,
    height: 44,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    flexShrink: 0,
  },
  thumbImg: { width: '100%', height: '100%' },
  thumbFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primaryLight,
  },
  rowInfo: { flex: 1, minWidth: 0, gap: 4 },
  rowName: { fontSize: 14, fontWeight: '700', color: COLORS.textPrimary },
  rowMetaLine: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  variantPill: {
    backgroundColor: COLORS.primaryLight,
    borderRadius: 7,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  variantPillText: { fontSize: 10, fontWeight: '700', color: COLORS.primaryDark },
  appCountText: { fontSize: 11, fontWeight: '700', color: COLORS.textSecondary, ...TYPE.tabular },
  reservedText: { fontSize: 11, fontWeight: '600', color: COLORS.info, ...TYPE.tabular },
  stepperWrap: { flexShrink: 0 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  stepValue: {
    minWidth: 38,
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.textPrimary,
    ...TYPE.tabular,
  },
  dim: { opacity: 0.4 },
  varianceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  matchBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 9,
    backgroundColor: COLORS.successLight,
  },
  matchBadgeText: { fontSize: 11, fontWeight: '700', color: COLORS.success },
  missingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 9,
    backgroundColor: COLORS.dangerLight,
    borderWidth: 1,
    borderColor: COLORS.dangerBorder,
  },
  missingBadgeText: { fontSize: 11, fontWeight: '800', color: COLORS.danger, ...TYPE.tabular },
  extraBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 9,
    backgroundColor: COLORS.warningLight,
    borderWidth: 1,
    borderColor: '#F5DFAA',
  },
  extraBadgeText: { fontSize: 11, fontWeight: '800', color: COLORS.warning, ...TYPE.tabular },
  removeAddedText: { fontSize: 11, fontWeight: '700', color: COLORS.danger },
  reasonWrap: { gap: 5 },
  reasonPrompt: { fontSize: 11, fontWeight: '700', color: COLORS.textSecondary },
  reasonChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  reasonChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  reasonChipExtra: {
    backgroundColor: COLORS.warning,
    borderColor: COLORS.warning,
  },
  reasonChipText: { fontSize: 11, fontWeight: '600', color: COLORS.textSecondary },
  reasonChipTextActive: { color: COLORS.textWhite, fontWeight: '700' },
  footer: {
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    marginHorizontal: -14,
    paddingHorizontal: 14,
    paddingTop: 10,
    gap: 8,
  },
  summaryText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
    textAlign: 'center',
    ...TYPE.tabular,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: COLORS.dangerLight,
    borderWidth: 1,
    borderColor: COLORS.dangerBorder,
  },
  errorText: { flex: 1, fontSize: 12, fontWeight: '600', color: COLORS.danger },
  submitBtn: {
    minHeight: 48,
    borderRadius: 24,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...SHADOWS.sm,
  },
  submitText: { ...TYPE.subhead, fontWeight: '700', color: COLORS.textWhite },
});
