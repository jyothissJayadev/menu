import React, { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS } from '../theme/colors';
import { useApp } from '../context/AppContext';
import { useToast } from '../context/ToastContext';
import { transferStock } from '../services/api';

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

export function ChillerControls({ rows, shop, setShop }) {
  const { batches, refreshBoard } = useApp();
  const [selection, setSelection] = useState(null);
  const { showToast } = useToast();
  const counts = { main: 0, new: 0 };
  for (const r of rows) counts[r.batch.location || 'main'] += r.qty;
  const available = batches.filter(b => (b.location || 'main') === shop && b.available > 0)
    .sort((a, b) => a.name.localeCompare(b.name) || a.variant.localeCompare(b.variant) || a.createdAt.localeCompare(b.createdAt));
  return (
    <ShopSelector value={shop} onChange={setShop} counts={counts}>
      <Pressable disabled={!available.length} style={[s.button, !available.length && s.dim]}
        onPress={() => setSelection(available)}>
        <Text style={s.text}>⇄ Transfer</Text>
      </Pressable>
      {selection && <TransferSheet shop={shop} batches={selection} close={() => setSelection(null)}
        refresh={refreshBoard} notify={showToast} />}
    </ShopSelector>
  );
}

function TransferSheet({ shop, batches, close, refresh, notify }) {
  const [qty, setQty] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const insets = useSafeAreaInsets();
  const target = shop === 'main' ? 'new' : 'main';
  const selected = batches.filter(b => qty[b._id]);
  const total = selected.reduce((sum, b) => sum + qty[b._id], 0);
  async function submit() {
    if (busy || !total) return;
    setBusy(true);
    try {
      await transferStock(shop, selected.map(b => ({ batchId: b._id, revision: b.revision, qty: qty[b._id] })));
    } catch (e) {
      setError(e.message);
      setBusy(false);
      await refresh();
      return;
    }
    close();
    notify('Moved ' + total + ' to ' + names[target]);
    await refresh();
  }
  return (
    <Modal transparent animationType="slide" onRequestClose={() => !busy && close()}>
      <View style={s.overlay}>
        <View style={[s.sheet, { paddingBottom: insets.bottom + 12 }]}>
          <View style={s.line}>
            <Text style={s.title}>{names[shop]} → {names[target]}</Text>
            <Pressable disabled={busy} hitSlop={10} onPress={close}><Text style={s.text}>Cancel</Text></Pressable>
          </View>
          <Text style={s.note}>Only available cakes can move. Oldest ready cakes move first within each batch.</Text>
          <ScrollView>
            {batches.map(b => {
              const n = qty[b._id] || 0;
              const label = [b.name, b.variant].filter(Boolean).join(' · ');
              const step = delta => {
                const disabled = busy || n + delta < 0 || n + delta > b.available;
                return <Pressable disabled={disabled} accessibilityLabel={(delta > 0 ? 'Add ' : 'Subtract ') + label}
                  style={[s.step, disabled && s.dim]} onPress={() => setQty({ ...qty, [b._id]: n + delta })}>
                  <Text style={s.title}>{delta > 0 ? '+' : '−'}</Text>
                </Pressable>;
              };
              return (
                <View key={b._id} style={s.line}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.text}>{label}</Text>
                    <Text style={s.note}>{b.available} available · {new Date(b.createdAt).toLocaleDateString()}</Text>
                  </View>
                  {step(-1)}<Text style={s.text}>{n}</Text>{step(1)}
                </View>
              );
            })}
          </ScrollView>
          {!!error && <Text style={{ color: COLORS.danger }}>{error}</Text>}
          <Pressable disabled={!total || busy} style={[s.button, s.active, { flex: 0 }, (!total || busy) && s.dim]} onPress={submit}>
            <Text style={[s.text, s.white]}>{busy ? 'Moving…' : 'Transfer ' + total + ' to ' + names[target]}</Text>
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
  overlay: { flex: 1, backgroundColor: '#0005', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '88%', padding: 18, gap: 10 },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingVertical: 9 },
  title: { color: COLORS.primaryDark, fontSize: 20, fontWeight: '700' },
  step: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EDF0F4' },
  note: { color: COLORS.textSecondary, fontSize: 12, lineHeight: 18 },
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
