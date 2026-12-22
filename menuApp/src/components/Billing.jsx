import { useApp } from '../context/AppContext';
import { apiRequest } from '../services/api';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { COLORS as c, TYPE } from '../theme/colors';
import { Ionicons } from '@expo/vector-icons';

const money = n => '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
const methods = { cash: 'Cash', upi: 'UPI', card: 'Card' };
const cents = n => Math.round(n * 100);

export function quote(subtotal, discount, paid = 0) {
  const base = cents(subtotal);
  const off = discount?.type === 'percentage'
    ? Math.round(base * cents(discount.value) / 10000)
    : cents(discount?.value || 0);
  return { total: (base - off) / 100, off: off / 100, due: (base - off - cents(paid)) / 100 };
}

function Action({ label, onPress, selected, primary, disabled }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
    style={[s.button, selected && s.selected, primary && s.primary, disabled && { opacity: 0.45 }]}>
    <Text style={[s.link, (selected || primary) && { color: c.surface }]}>{label}</Text>
  </Pressable>;
}

function Line({ label, value, strong }) {
  return <View style={[s.row, strong && s.rule]}>
    <Text style={[s.text, strong && TYPE.headline]}>{label}</Text>
    <Text style={[s.text, strong && TYPE.title3]}>{value}</Text>
  </View>;
}

export function OrderPaymentSheet({ order, kind, close, onDelivered }) {
  const { refreshBoard } = useApp();
  const [revision] = useState(order.revision);
  const deliver = kind === 'deliver';
  async function submit(body, credit = false) {
    try {
      await apiRequest(`/orders/${order._id}/${credit ? 'status' : 'payments'}`, {
        method: credit ? 'PATCH' : 'POST',
        body: JSON.stringify({ ...body, revision, deliver }),
      });
    } finally {
      await refreshBoard();
    }
    if (deliver) onDelivered?.();
  }
  return <EntrySheet kind={kind} close={close} onSave={submit}
    limit={kind === 'refund' ? order.amountPaid : order.balanceDue}
    credit={deliver ? () => submit({ status: 'delivered', credit: true }, true) : null} />;
}

function EntrySheet({ kind, limit, initial, onSave, close, credit }) {
  const discount = kind === 'discount';
  const refund = kind === 'refund';
  const [percent, setPercent] = useState(initial?.type === 'percentage');
  const [method, setMethod] = useState(initial?.method);
  const [input, setInput] = useState(String(initial?.value ?? initial?.amount ?? (discount || refund ? '' : limit)));
  const [note, setNote] = useState(initial?.reason || initial?.note || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [id] = useState(() => Date.now() + '-' + Math.random().toString(36).slice(2));
  const value = Number(input);
  const data = discount ? { type: percent ? 'percentage' : 'amount', value, reason: note }
    : { type: refund ? 'refund' : 'payment', amount: value, method, note, id };
  const left = quote(limit, discount ? data : null, discount ? 0 : value).due;
  const valid = /^\d+(\.\d{0,2})?$/.test(input) && value > 0 && value <= (percent ? 100 : limit)
    && (kind !== 'deliver' || left === 0);
  async function submit(action) {
    setBusy(true);
    try {
      await action();
      close();
    } catch (e) {
      setError(e.message || 'Check the order and try again.');
      setBusy(false);
    }
  }
  return <Modal transparent animationType="slide" onRequestClose={() => !busy && close()}>
    <KeyboardAvoidingView style={s.shade} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView style={s.sheet} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <View style={s.row}>
          <Text style={TYPE.title3}>{discount ? 'Order discount' : refund ? 'Record refund' : kind === 'deliver' ? 'Payment pending' : 'Record payment'}</Text>
          <Action label="Close" disabled={busy} onPress={close} />
        </View>
        <Line label={discount ? 'Subtotal' : refund ? 'Paid' : 'Balance due'} value={money(limit)} />
        {discount && <View style={s.choices}>{[false, true].map(p =>
          <Action key={String(p)} label={p ? '% Percentage' : '₹ Amount'} selected={percent === p}
            onPress={() => { setPercent(p); setInput(''); }} />)}</View>}
        <TextInput accessibilityLabel={discount ? 'Discount' : 'Amount'} style={s.input} keyboardType="decimal-pad"
          placeholder={percent ? 'Percentage' : 'Amount in ₹'} value={input} onChangeText={setInput} editable={kind !== 'deliver'} />
        {kind !== 'deliver' && <View style={s.choices}>
          {(discount ? percent ? [5,10,15,20] : [50,100,200] : [25,50,75,100]).map(n =>
            <Action key={n} label={discount && !percent ? money(n) : n === 100 ? 'Full' : n + '%'}
              onPress={() => setInput(String(discount ? n : Math.round(cents(limit) * n / 100) / 100))} />)}
        </View>}
        {!discount && <View style={s.choices}>{Object.entries(methods).map(([key, label]) =>
          <Action key={key} label={label} selected={method === key} onPress={() => setMethod(key)} />)}</View>}
        <TextInput style={s.input} placeholder={discount ? 'Reason (optional)' : 'Reference or note (optional)'}
          value={note} maxLength={200} onChangeText={setNote} />
        {valid ? <Line strong label={discount ? 'New total' : refund ? 'Net paid' : 'Remaining balance'} value={money(left)} />
          : <Text style={{ color: c.danger }}>Enter a positive value up to {percent ? '100%' : money(limit)}.</Text>}
        {!!error && <Text style={{ color: c.danger }}>{error}</Text>}
        <Action primary disabled={busy || !valid || (!discount && !method)} onPress={() => submit(() => onSave(data))}
          label={discount ? 'Apply discount' : kind === 'deliver' ? 'Collect & deliver' : (refund ? 'Record refund ' : 'Record ') + money(value || 0)} />
        {initial && <Action label="Remove" disabled={busy} onPress={() => submit(() => onSave(null))} />}
        {credit && <Action label="Deliver without payment" disabled={busy} onPress={() => submit(credit)} />}
      </ScrollView>
    </KeyboardAvoidingView>
  </Modal>;
}

export function Bill({ subtotal, discount, payment, setDiscount, setPayment, direct, order, open, manager, cartItems, onEditItems, style }) {
  const editing = !!setDiscount;
  const [expanded, setExpanded] = useState(false);
  const [kind, setKind] = useState(null);
  const { total, off, due } = quote(subtotal, discount, payment?.amount ?? order?.amountPaid);
  const legacy = order && !order.payments;
  const remaining = editing ? due : order.balanceDue - order.refundDue;
  const itemCount = cartItems ? cartItems.reduce((n, item) => n + item.quantity, 0) : 0;
  const summary = legacy
    ? { label: 'Payment unrecorded', color: c.textSecondary }
    : order?.status === 'cancelled' && !remaining
      ? { label: 'Cancelled', color: c.textSecondary }
      : (!!order || !!payment)
        ? remaining < 0
          ? { label: 'Refund due ' + money(Math.abs(remaining)), color: c.danger }
          : remaining
            ? { label: 'Balance due ' + money(remaining), color: '#945100' }
            : { label: 'Paid in full', color: c.success }
        : null;
  const collapsedSubtitle = summary?.label;
  return <View style={[s.card, style]}>
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      onPress={() => setExpanded(prev => !prev)}
      style={s.row}
    >
      <View style={s.headerText}>
        <Text style={TYPE.title3}>Bill & payment</Text>
        {!expanded && collapsedSubtitle && (
          <Text style={[s.meta, { color: summary ? summary.color : c.textSecondary }]} numberOfLines={1}>
            {collapsedSubtitle}
          </Text>
        )}
      </View>
      <View style={s.headerRight}>
        <Text style={s.headerTotal}>{money(total)}</Text>
        <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={c.textSecondary} />
      </View>
    </Pressable>
    {cartItems && (
      <View style={[s.cartList, expanded && s.cartListExpanded]}>
        {cartItems.length > 0 ? (
          <>
            {cartItems.map((item) => (
              <View key={item.id} style={s.row}>
                <Text style={s.cartItemName} numberOfLines={1}>
                  <Text style={s.cartItemQty}>{item.quantity}× </Text>
                  {item.name}
                  {item.variant ? ` (${item.variant})` : ''}
                </Text>
                <Text style={s.cartItemPrice}>{money(item.price * item.quantity)}</Text>
              </View>
            ))}
            {onEditItems && (
              <View style={s.row}>
                <Text style={s.meta}>
                  {itemCount} {itemCount === 1 ? 'item' : 'items'}
                </Text>
                <Pressable accessibilityRole="button" onPress={onEditItems} hitSlop={6}>
                  <Text style={s.editLink}>Edit</Text>
                </Pressable>
              </View>
            )}
          </>
        ) : (
          <View style={s.row}>
            <Text style={s.meta}>Your cart is empty</Text>
            {onEditItems && (
              <Pressable accessibilityRole="button" onPress={onEditItems}>
                <Text style={s.editLink}>Browse Menu</Text>
              </Pressable>
            )}
          </View>
        )}
      </View>
    )}
    {expanded && <>
      {(editing || !!discount) && <Line label="Subtotal" value={money(subtotal)} />}
      {!!discount && <Line label={discount.type === 'percentage' ? 'Discount (' + discount.value + '%)' : 'Discount'} value={'−' + money(off)} />}
      {!!discount?.reason && <Text>{discount.reason}</Text>}
      {editing && <Action label={discount ? 'Edit discount' : '+ Add discount'} onPress={() => setKind('discount')} />}
      <Line strong label="Order total" value={money(total)} />
      {order?.payments?.map(p => <View key={p.id}>
        <Line label={(p.type === 'refund' ? 'Refund' : 'Received') + ' · ' + methods[p.method]} value={money(p.amount)} />
        <Text style={s.meta}>{new Date(p.createdAt).toLocaleString('en-IN')} · {p.by}{p.note ? ' · ' + p.note : ''}</Text>
      </View>)}
      {!!payment && <Line label={'Received · ' + methods[payment.method]} value={money(payment.amount)} />}
      {setPayment && (total > 0 || !!payment) && <Action label={payment ? 'Edit payment' : direct ? '+ Record payment' : '+ Add advance payment'} onPress={() => setKind('payment')} />}
      {legacy ? <Text>Payment unrecorded</Text> : order?.status === 'cancelled' && !remaining ? <Text>Cancelled</Text>
        : (!!order || !!payment) && <Line strong label={remaining < 0 ? 'Refund due' : remaining ? 'Balance due' : 'Paid in full'} value={money(Math.abs(remaining))} />}
      {!editing && remaining > 0 && <Action primary label={'Collect balance ' + money(remaining)} onPress={() => open('payment')} />}
      {!editing && manager && order.amountPaid > 0 && <Action label="Record refund" onPress={() => open('refund')} />}
    </>}
    {kind && <EntrySheet kind={kind} limit={kind === 'discount' ? subtotal : total}
      initial={kind === 'discount' ? discount : payment} onSave={kind === 'discount' ? setDiscount : setPayment} close={() => setKind(null)} />}
  </View>;
}

export function PaymentLabel({ order }) {
  const { paymentStatus: status, balanceDue, refundDue } = order;
  if (order.status === 'cancelled' && !refundDue) return null;
  return <Text style={[s.meta, { color: refundDue ? c.danger : status === 'paid' ? c.success : status === 'partial' ? '#945100' : c.textSecondary }]}>
    {refundDue ? 'Refund ' + money(refundDue) : !status ? 'Payment unrecorded' : balanceDue ? money(balanceDue) + ' due' : '✓ Paid'}
  </Text>;
}

const s = StyleSheet.create({
  card: { backgroundColor: c.surface, padding: 16, gap: 10, marginVertical: 12, borderRadius: 20, borderWidth: 1, borderColor: c.border },
  shade: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#180D344D' },
  sheet: { flexGrow: 0, maxHeight: '92%', backgroundColor: c.surface, borderTopLeftRadius: 26, borderTopRightRadius: 26 },
  content: { padding: 20, paddingBottom: 42, gap: 14 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  headerText: { flex: 1, gap: 2 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  headerTotal: { ...TYPE.headline, color: c.primaryDark, ...TYPE.tabular },
  cartList: {
    gap: 5,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.borderLight,
  },
  cartListExpanded: {
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  cartItemName: { flex: 1, fontSize: 13, fontWeight: '600', color: c.textPrimary, minWidth: 0 },
  cartItemQty: { fontWeight: '800', color: c.primaryDark, fontVariant: ['tabular-nums'] },
  cartItemPrice: { fontSize: 13, fontWeight: '700', color: c.textSecondary, fontVariant: ['tabular-nums'] },
  editLink: { fontSize: 12, fontWeight: '800', color: c.primary, textDecorationLine: 'underline' },
  rule: { paddingTop: 12, borderTopWidth: 1, borderColor: c.border },
  choices: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  button: { backgroundColor: c.primarySoft, paddingHorizontal: 14, minHeight: 44, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  primary: { backgroundColor: c.primary, minHeight: 52 },
  selected: { backgroundColor: c.primary },
  link: { color: c.primary, fontWeight: '700' },
  text: { fontSize: 15, color: c.textPrimary, flexShrink: 1, fontVariant: ['tabular-nums'] },
  meta: { color: c.textSecondary, fontSize: 12, fontWeight: '600' },
  input: { borderWidth: 1, borderColor: c.primaryBorderStrong, padding: 14, fontSize: 17, borderRadius: 14, color: c.textPrimary },
});
