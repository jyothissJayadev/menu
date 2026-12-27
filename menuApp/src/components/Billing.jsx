import { useApp } from '../context/AppContext';
import { apiRequest } from '../services/api';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { COLORS as c, TYPE } from '../theme/colors';
import { Ionicons } from '@expo/vector-icons';

const money = n => '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
const methods = { cash: 'Cash', upi: 'UPI' };
const methodLabels = { ...methods, card: 'Card' };
const cents = n => Math.round(n * 100);
const makePaymentId = () => Date.now() + '-' + Math.random().toString(36).slice(2);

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
  if (deliver) {
    return <DeliverSheet order={order} close={close} onSubmit={submit} />;
  }
  return <EntrySheet kind={kind} close={close} onSave={submit}
    limit={kind === 'refund' ? order.amountPaid : order.balanceDue} />;
}

function DeliverSheet({ order, close, onSubmit }) {
  const subtotal = order.subtotal ?? order.total;
  const paid = order.amountPaid || 0;
  const [discount, setDiscount] = useState(order.discount ?? null);
  const [discountDirty, setDiscountDirty] = useState(false);
  const [showDiscount, setShowDiscount] = useState(false);
  const [discountInput, setDiscountInput] = useState('');
  const [discountError, setDiscountError] = useState('');
  const [method, setMethod] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [id] = useState(() => makePaymentId());

  const { total, off, due } = quote(subtotal, discount, paid);
  const maxDiscount = Math.max(0, (cents(subtotal) - cents(paid)) / 100);
  const canDeliverPaid = due === 0 || (due > 0 && Boolean(method));

  const applyDiscount = () => {
    const trimmed = discountInput.trim();
    if (!trimmed) {
      setDiscountError('Enter a discount amount.');
      return;
    }
    if (!/^\d+(\.\d{0,2})?$/.test(trimmed)) {
      setDiscountError('Enter a valid amount.');
      return;
    }
    const val = Number(trimmed);
    if (val <= 0) {
      setDiscountError('Discount must be greater than ₹0.');
      return;
    }
    if (val > maxDiscount) {
      setDiscountError(`Discount cannot exceed ${money(maxDiscount)}.`);
      return;
    }
    setDiscount({ type: 'amount', value: val, reason: '' });
    setDiscountDirty(true);
    setDiscountError('');
    setShowDiscount(false);
    setDiscountInput('');
  };

  const removeDiscount = () => {
    setDiscount(null);
    setDiscountDirty(true);
    setDiscountError('');
    setDiscountInput('');
    setShowDiscount(false);
  };

  async function submit(action) {
    setBusy(true);
    setError('');
    try {
      await action();
      close();
    } catch (e) {
      setError(e.message || 'Check the order and try again.');
      setBusy(false);
    }
  }

  const discountPayload = discountDirty ? { discount } : {};

  return (
    <Modal transparent animationType="slide" onRequestClose={() => !busy && close()}>
      <KeyboardAvoidingView style={s.shade} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView style={s.sheet} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
          <View style={s.row}>
            <Text style={TYPE.title3}>Collect & deliver</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close payment sheet"
              disabled={busy}
              onPress={close}
              style={s.closeIconBtn}
            >
              <Ionicons name="close" size={20} color={c.textSecondary} />
            </Pressable>
          </View>

          {/* Clean summary card (no disabled input) */}
          <View style={s.summaryBox}>
            {(off > 0 || paid > 0) && (
              <View style={s.summaryMetaGroup}>
                <View style={s.row}>
                  <Text style={s.summaryMetaLabel}>Subtotal</Text>
                  <Text style={s.summaryMetaVal}>{money(subtotal)}</Text>
                </View>
                {off > 0 && (
                  <View style={s.row}>
                    <Text style={[s.summaryMetaLabel, { color: c.success }]}>
                      Discount{discount?.type === 'percentage' ? ` (${discount.value}%)` : ''}
                    </Text>
                    <Text style={[s.summaryMetaVal, { color: c.success }]}>−{money(off)}</Text>
                  </View>
                )}
                {paid > 0 && (
                  <View style={s.row}>
                    <Text style={s.summaryMetaLabel}>Already paid</Text>
                    <Text style={s.summaryMetaVal}>−{money(paid)}</Text>
                  </View>
                )}
                <View style={s.summaryRule} />
              </View>
            )}
            <View style={s.row}>
              <Text style={s.dueLabel}>{due > 0 ? 'Amount to collect' : 'Balance due'}</Text>
              <Text style={[s.dueAmount, due === 0 && { color: c.success }]}>{money(due)}</Text>
            </View>
          </View>

          {/* Inline discount section */}
          <View style={s.discountSection}>
            <View style={s.row}>
              <Text style={s.fieldLabel}>Discount</Text>
              <View style={s.headerRight}>
                {discount && !showDiscount && (
                  <Pressable accessibilityRole="button" onPress={removeDiscount} hitSlop={8}>
                    <Text style={s.removeLink}>Remove</Text>
                  </Pressable>
                )}
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => {
                    setShowDiscount(prev => !prev);
                    setDiscountError('');
                    if (!showDiscount && discount?.type === 'amount') {
                      setDiscountInput(String(discount.value));
                    } else if (!showDiscount) {
                      setDiscountInput('');
                    }
                  }}
                  style={[s.discountChip, !!discount && s.discountChipActive]}
                >
                  <Ionicons
                    name={discount ? 'pricetag' : 'pricetag-outline'}
                    size={12}
                    color={discount ? c.primary : c.primaryDark}
                  />
                  <Text style={s.discountChipText}>
                    {showDiscount ? 'Cancel' : discount ? 'Edit' : '+ Add discount'}
                  </Text>
                </Pressable>
              </View>
            </View>

            {showDiscount && (
              <View style={s.discountEditor}>
                <TextInput
                  accessibilityLabel="Discount amount"
                  style={s.input}
                  keyboardType="decimal-pad"
                  placeholder="Enter discount in ₹"
                  placeholderTextColor={c.textLight}
                  value={discountInput}
                  onChangeText={(val) => {
                    setDiscountInput(val);
                    if (discountError) setDiscountError('');
                  }}
                />
                <View style={s.choices}>
                  {[50, 20, 10].filter(n => n <= maxDiscount).map(n => (
                    <Action
                      key={n}
                      label={money(n)}
                      onPress={() => {
                        setDiscountInput(String(n));
                        if (discountError) setDiscountError('');
                      }}
                    />
                  ))}
                  <Action primary label="Apply" onPress={applyDiscount} />
                </View>
                {!!discountError && <Text style={{ color: c.danger, fontSize: 13 }}>{discountError}</Text>}
              </View>
            )}
          </View>

          {/* Payment method selector (only needed when balance remains) */}
          {due > 0 && (
            <View style={{ gap: 8 }}>
              <Text style={s.fieldLabel}>Payment method</Text>
              <View style={s.deliverMethodRow}>
                {Object.entries(methods).map(([key, label]) => {
                  const selected = method === key;
                  return (
                    <Pressable
                      key={key}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      onPress={() => setMethod(key)}
                      style={[s.deliverMethodBtn, selected && s.deliverMethodBtnActive]}
                    >
                      <Text style={[s.deliverMethodText, selected && s.deliverMethodTextActive]}>
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          {!!error && <Text style={{ color: c.danger, fontSize: 13 }}>{error}</Text>}

          <View style={{ gap: 8, marginTop: 2 }}>
            <Action
              primary
              disabled={busy || !canDeliverPaid || total < paid}
              label={due > 0 ? `Collect ${money(due)} & deliver` : 'Mark delivered'}
              onPress={() =>
                submit(() =>
                  due > 0
                    ? onSubmit({
                        type: 'payment',
                        amount: due,
                        method,
                        note: '',
                        id,
                        ...discountPayload,
                      })
                    : onSubmit({ status: 'delivered', credit: true, ...discountPayload }, true)
                )
              }
            />
            {due > 0 && (
              <Action
                label="Deliver without payment"
                disabled={busy}
                onPress={() =>
                  submit(() => onSubmit({ status: 'delivered', credit: true, ...discountPayload }, true))
                }
              />
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function EntrySheet({ kind, limit, initial, onSave, close, credit }) {
  const discount = kind === 'discount';
  const refund = kind === 'refund';
  const [method, setMethod] = useState(initial?.method);
  const [input, setInput] = useState(String(initial?.value ?? initial?.amount ?? (discount || refund ? '' : limit)));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [id] = useState(() => Date.now() + '-' + Math.random().toString(36).slice(2));
  const value = Number(input);
  const data = discount ? { type: 'amount', value, reason: '' }
    : { type: refund ? 'refund' : 'payment', amount: value, method, note: '', id };
  const left = quote(limit, discount ? data : null, discount ? 0 : value).due;
  const valid = /^\d+(\.\d{0,2})?$/.test(input) && value > 0 && value <= limit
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
        <TextInput accessibilityLabel={discount ? 'Discount' : 'Amount'} style={s.input} keyboardType="decimal-pad"
          placeholder="Amount in ₹" value={input} onChangeText={setInput} editable={kind !== 'deliver'} />
        {kind !== 'deliver' && <View style={s.choices}>
          {(discount ? [50, 20, 10] : [25, 50, 75, 100]).map(n =>
            <Action key={n} label={discount ? money(n) : n === 100 ? 'Full' : n + '%'}
              onPress={() => setInput(String(discount ? n : Math.round(cents(limit) * n / 100) / 100))} />)}
        </View>}
        {!discount && <View style={s.choices}>{Object.entries(methods).map(([key, label]) =>
          <Action key={key} label={label} selected={method === key} onPress={() => setMethod(key)} />)}</View>}
        {valid ? <Line strong label={discount ? 'New total' : refund ? 'Net paid' : 'Remaining balance'} value={money(left)} />
          : <Text style={{ color: c.danger }}>Enter a positive value up to {money(limit)}.</Text>}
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

  const selectMethod = (key) => {
    if (!setPayment) return;
    if (key === 'unpaid') {
      setPayment(null);
      return;
    }
    if (total <= 0) return;
    setPayment({
      type: 'payment',
      amount: total,
      method: key,
      note: payment?.method === key ? payment.note || '' : '',
      id: payment?.id || makePaymentId(),
    });
  };

  const handleDiscountSave = (nextDiscount) => {
    const wasFullPayment = payment && Math.abs(payment.amount - total) < 0.01;
    setDiscount(nextDiscount);
    if (wasFullPayment && setPayment) {
      const nextQuote = quote(subtotal, nextDiscount, 0);
      if (nextQuote.total > 0) {
        setPayment({ ...payment, amount: nextQuote.total });
      } else {
        setPayment(null);
      }
    }
  };

  if (cartItems) {
    const paymentStatusColor = due < 0 ? c.danger : due > 0 ? '#945100' : c.success;
    const activeMethod = payment ? payment.method : 'unpaid';
    return (
      <View style={[s.card, s.checkoutCard, style]}>
        {/* Items header + cake list (always visible) */}
        <View style={s.row}>
          <Text style={s.sectionLabel}>
            {cartItems.length > 0
              ? `Order (${itemCount} ${itemCount === 1 ? 'item' : 'items'})`
              : 'Order'}
          </Text>
          {onEditItems && (
            <Pressable accessibilityRole="button" onPress={onEditItems} hitSlop={8}>
              <Text style={s.editLink}>{cartItems.length > 0 ? 'Edit' : 'Browse Menu'}</Text>
            </Pressable>
          )}
        </View>

        {cartItems.length > 0 ? (
          <View style={s.checkoutItems}>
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
          </View>
        ) : (
          <Text style={s.meta}>Your cart is empty</Text>
        )}

        {/* Discount & totals */}
        <View style={s.checkoutDivider} />
        {!!discount && (
          <View style={s.summaryLines}>
            <View style={s.row}>
              <Text style={s.meta}>Subtotal</Text>
              <Text style={s.cartItemPrice}>{money(subtotal)}</Text>
            </View>
            <View style={s.row}>
              <Text style={s.discountLineText} numberOfLines={1}>
                Discount{discount.type === 'percentage' ? ` (${discount.value}%)` : ''}
                {discount.reason ? ` · ${discount.reason}` : ''}
              </Text>
              <Text style={s.discountLineValue}>−{money(off)}</Text>
            </View>
            {setPayment && (
              <View style={[s.row, s.discountedTotalRow]}>
                <Text style={s.sectionLabel}>Total</Text>
                <Text style={s.headerTotal}>{money(total)}</Text>
              </View>
            )}
          </View>
        )}

        <View style={s.row}>
          <Text style={s.sectionLabel}>{setPayment ? 'Payment' : 'Total'}</Text>
          <View style={s.headerRight}>
            {editing && (
              <Pressable
                accessibilityRole="button"
                onPress={() => setKind('discount')}
                hitSlop={6}
                style={[s.discountChip, !!discount && s.discountChipActive]}
              >
                <Ionicons
                  name={discount ? 'pricetag' : 'pricetag-outline'}
                  size={12}
                  color={discount ? c.primary : c.primaryDark}
                />
                <Text style={s.discountChipText}>
                  {discount ? `−${money(off)}` : 'Discount'}
                </Text>
              </Pressable>
            )}
            {!setPayment && <Text style={s.headerTotal}>{money(total)}</Text>}
          </View>
        </View>

        {/* 1-tap payment method selector for new orders */}
        {setPayment && (
          <>
            <View style={s.methodRow}>
              {[
                { key: 'unpaid', label: 'Unpaid' },
                { key: 'upi', label: 'UPI' },
                { key: 'cash', label: 'Cash' },
              ].map((opt) => {
                const selected = activeMethod === opt.key;
                const disabled = opt.key !== 'unpaid' && total <= 0;
                return (
                  <Pressable
                    key={opt.key}
                    disabled={disabled}
                    accessibilityRole="radio"
                    accessibilityState={{ selected, disabled }}
                    onPress={() => selectMethod(opt.key)}
                    style={[
                      s.methodPill,
                      selected && (opt.key === 'unpaid' ? s.methodPillUnpaid : s.methodPillActive),
                      disabled && { opacity: 0.4 },
                    ]}
                  >
                    <Text
                      style={[
                        s.methodPillText,
                        selected && (opt.key === 'unpaid' ? s.methodPillTextUnpaid : s.methodPillTextActive),
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={s.row}>
              <Text style={[s.statusNote, { color: payment ? paymentStatusColor : c.textSecondary }]} numberOfLines={1}>
                {!payment
                  ? `Pay later · Balance ${money(total)}`
                  : due < 0
                    ? `Payment exceeds total by ${money(Math.abs(due))}`
                    : due > 0
                      ? `Paid ${money(payment.amount)} (${methodLabels[payment.method]}) · Due ${money(due)}`
                      : `Paid ${money(payment.amount)} via ${methodLabels[payment.method]}`}
              </Text>
              {total > 0 && (!payment || due < 0) && (
                <Pressable accessibilityRole="button" onPress={() => setKind('payment')} hitSlop={8}>
                  <Text style={s.editLink}>{payment ? 'Fix' : 'Advance'}</Text>
                </Pressable>
              )}
            </View>
          </>
        )}

        {/* Read-only payment summary when editing an existing order */}
        {!setPayment && order && (
          <View style={s.row}>
            <Text style={[s.statusNote, { color: remaining < 0 ? c.danger : remaining > 0 ? '#945100' : c.success }]}>
              {legacy
                ? 'Payment unrecorded'
                : remaining < 0
                  ? `Refund due ${money(Math.abs(remaining))}`
                  : remaining > 0
                    ? `Paid ${money(order.amountPaid || 0)} · Due ${money(remaining)}`
                    : 'Paid in full'}
            </Text>
          </View>
        )}

        {kind && (
          <EntrySheet
            kind={kind}
            limit={kind === 'discount' ? subtotal : total}
            initial={kind === 'discount' ? discount : payment}
            onSave={kind === 'discount' ? handleDiscountSave : setPayment}
            close={() => setKind(null)}
          />
        )}
      </View>
    );
  }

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
    {expanded && <>
      {(editing || !!discount) && <Line label="Subtotal" value={money(subtotal)} />}
      {!!discount && <Line label={discount.type === 'percentage' ? 'Discount (' + discount.value + '%)' : 'Discount'} value={'−' + money(off)} />}
      {!!discount?.reason && <Text>{discount.reason}</Text>}
      {editing && <Action label={discount ? 'Edit discount' : '+ Add discount'} onPress={() => setKind('discount')} />}
      <Line strong label="Order total" value={money(total)} />
      {order?.payments?.map(p => <View key={p.id}>
        <Line label={(p.type === 'refund' ? 'Refund' : 'Received') + ' · ' + (methodLabels[p.method] || p.method)} value={money(p.amount)} />
        <Text style={s.meta}>{new Date(p.createdAt).toLocaleString('en-IN')} · {p.by}{p.note ? ' · ' + p.note : ''}</Text>
      </View>)}
      {!!payment && <Line label={'Received · ' + (methodLabels[payment.method] || payment.method)} value={money(payment.amount)} />}
      {setPayment && (total > 0 || !!payment) && <Action label={payment ? 'Edit payment' : direct ? '+ Record payment' : '+ Add advance payment'} onPress={() => setKind('payment')} />}
      {legacy ? <Text>Payment unrecorded</Text> : order?.status === 'cancelled' && !remaining ? <Text>Cancelled</Text>
        : (!!order || !!payment) && <Line strong label={remaining < 0 ? 'Refund due' : remaining ? 'Balance due' : 'Paid in full'} value={money(Math.abs(remaining))} />}
      {!editing && open && remaining > 0 && <Action primary label={'Collect balance ' + money(remaining)} onPress={() => open('payment')} />}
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
  checkoutCard: { padding: 13, gap: 9, marginVertical: 0, borderRadius: 18, borderColor: c.borderLight },
  checkoutItems: { gap: 4 },
  checkoutDivider: { height: StyleSheet.hairlineWidth, backgroundColor: c.borderLight, marginVertical: 1 },
  sectionLabel: { fontSize: 13, fontWeight: '700', color: c.textPrimary },
  summaryLines: { gap: 3 },
  discountLineText: { flex: 1, fontSize: 12, fontWeight: '600', color: c.success },
  discountLineValue: { fontSize: 12, fontWeight: '700', color: c.success, fontVariant: ['tabular-nums'] },
  discountedTotalRow: {
    paddingTop: 4,
    marginTop: 2,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.borderLight,
  },
  discountChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: c.primarySoft,
    borderWidth: 1,
    borderColor: c.primaryBorder,
  },
  discountChipActive: {
    backgroundColor: c.primaryLight,
    borderColor: c.primaryBorderStrong,
  },
  discountChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: c.primaryDark,
    fontVariant: ['tabular-nums'],
  },
  methodRow: {
    flexDirection: 'row',
    gap: 6,
  },
  methodPill: {
    flex: 1,
    minHeight: 38,
    borderRadius: 11,
    backgroundColor: c.surfaceAlt,
    borderWidth: 1,
    borderColor: c.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  methodPillActive: {
    backgroundColor: c.primary,
    borderColor: c.primaryDark,
  },
  methodPillUnpaid: {
    backgroundColor: c.surface,
    borderColor: c.primaryBorderStrong,
  },
  methodPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: c.textSecondary,
  },
  methodPillTextActive: {
    color: c.surface,
  },
  methodPillTextUnpaid: {
    color: c.primaryDark,
  },
  statusNote: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  shade: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#180D344D' },
  sheet: { flexGrow: 0, maxHeight: '92%', backgroundColor: c.surface, borderTopLeftRadius: 26, borderTopRightRadius: 26 },
  content: { padding: 20, paddingBottom: 42, gap: 14 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  headerText: { flex: 1, gap: 2 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  headerTotal: { ...TYPE.headline, color: c.primaryDark, ...TYPE.tabular },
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
  closeIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: c.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryBox: {
    backgroundColor: c.primarySoft,
    borderWidth: 1,
    borderColor: c.primaryBorder,
    borderRadius: 18,
    padding: 16,
    gap: 8,
  },
  summaryMetaGroup: {
    gap: 6,
  },
  summaryMetaLabel: {
    fontSize: 13.5,
    fontWeight: '600',
    color: c.textSecondary,
  },
  summaryMetaVal: {
    fontSize: 13.5,
    fontWeight: '700',
    color: c.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  summaryRule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: c.primaryBorderStrong,
    opacity: 0.6,
    marginVertical: 4,
  },
  dueLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: c.textPrimary,
  },
  dueAmount: {
    fontSize: 24,
    fontWeight: '800',
    color: c.primaryDark,
    fontVariant: ['tabular-nums'],
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: c.textSecondary,
  },
  discountSection: {
    gap: 10,
  },
  discountEditor: {
    gap: 10,
  },
  removeLink: {
    fontSize: 12,
    fontWeight: '700',
    color: c.danger,
  },
  deliverMethodRow: {
    flexDirection: 'row',
    gap: 10,
  },
  deliverMethodBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: c.surfaceAlt,
    borderWidth: 1.5,
    borderColor: c.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deliverMethodBtnActive: {
    backgroundColor: c.primary,
    borderColor: c.primaryDark,
  },
  deliverMethodText: {
    fontSize: 15,
    fontWeight: '700',
    color: c.textSecondary,
  },
  deliverMethodTextActive: {
    color: c.surface,
  },
});
