import assert from 'node:assert/strict';
import test from 'node:test';
import { transferRows, inShop, orderShopName, orderReference, matchesOrderReference, displayOrderNumber, isActiveOrder, kitchenActivity, receiptActivity, dayKey, deliveryList, orderActivity, orderTiming, pickupDay, pickupAt, productionBoard, sectionsFor } from '../src/productionBoard.js';

const now = Date.parse('2026-12-19T19:10:00+05:30');
const order = { _id: 'a', orderNo: 'ORD-8', createdAt: new Date(now).toISOString(), date: '2026-12-20', time: '12:10 AM' };
const batch = { _id: 'b', orderId: 'a', pending: 2, history: [], available: 0, reserved: {} };

test('shop dates handle both legacy formats, midnight and creation dates', () => {
  for (const date of ['Fri 1-Jan', 'Fri 1 Jan']) {
    assert.equal(pickupDay({ ...order, date }), '2027-01-01');
  }
  assert.equal(pickupAt(order), Date.parse('2026-12-20T00:10:00+05:30'));
  const immediate = { ...order, date: 'Today', time: 'ASAP' };
  assert.match(orderTiming(immediate, now + 1000).group, /Today/);
  assert.match(orderTiming(immediate, now + 86400000).group, /19 Dec 2026/);
});

test('active orders prioritise overdue, newest ASAP, then earliest delivery in IST', () => {
  const future = { ...order, createdAt: '2026-12-18T18:29:00Z', date: '2027-01-20' };
  const late = { ...order, date: '2026-12-19', time: '7:00 PM' };
  const tonight = { ...late, time: '8:00 PM' };
  const later = { ...late, time: '21:30', createdAt: '2026-12-18T18:31:00Z' };
  const asap = { ...order, date: 'Today', time: 'ASAP' };
  const older = { ...asap, createdAt: '2026-12-19T11:00:00Z' };
  const rows = deliveryList([future, older, later, order, late, tonight, asap], now);
  assert.deepEqual(rows.map(row => row.order), [late, asap, older, tonight, later, order, future]);
  assert.match(rows[0].group, /Overdue/);
  assert.match(rows[1].group, /ASAP/);
  assert.match(rows[3].group, /Today/);
  assert.equal(rows[3].group, rows[4].group);
  assert.match(rows[5].group, /Tomorrow/);
  assert.match(rows[6].group, /20 Jan 2027/);
});

test('order activity separates placement from delivery and skips duplicate statuses', () => {
  const history = ['pending', 'cooking', 'cooking', 'ready', 'delivered'].map(status => ({ status, at: order.createdAt }));
  const lines = orderActivity({ ...order, status: 'delivered', history });
  assert.deepEqual(lines.map(line => line.label), ['Order placed', 'Started preparing', 'Ready', 'Delivered']);
  assert.equal(lines[0].date, '19 Dec 2026');
  assert.match(lines[0].time, /7:10\s*pm/i);
  assert.equal(orderActivity({ ...order, status: 'cancelled' }).at(-1).label, 'Cancelled');
});

test('orders always finish 30 minutes early across midnight and display deadlines stay independent', () => {
  const { baking } = productionBoard([batch], [order]);
  assert.equal(dayKey(baking[0].at), '2026-12-19');
  assert.equal(pickupAt(order) - baking[0].at, 1800000);
  const manual = productionBoard([{ ...batch, orderId: null, due: '2026-12-20 12:05 AM' }], [order]);
  assert.equal(sectionsFor(manual.baking, 'baking', now, {}, false)[0].data.length, 1);
  assert.equal(sectionsFor(manual.baking, 'baking', now, { '2026-12-20': false }, false)[0].data.length, 0);
  assert.equal(sectionsFor(manual.baking, 'baking', now, { '2026-12-20': false }, true)[0].data.length, 1);
  const legacy = productionBoard([{ ...batch, due: "2026-12-20 12:05 AM" }], [{ ...order, bufferMinutes: 0 }]);
  assert.equal(legacy.baking[0].at, baking[0].at);
});

test('partial completions keep production dates across reservations, sales, rework and disposal', () => {
  const event = (action, day, fields = {}) => ({
    action, at: '2026-12-' + day + 'T12:00:00+05:30', qty: 1, ...fields,
  });
  const display = {
    ...batch, orderId: null, pending: 0, available: 1, reserved: {}, orderNumbers: { a: 'ORD-8' },
    history: [
      event('cooking → available', 18, { qty: 2 }),
      event('cooking → available', 19),
      event('available → cooking', 19, { completion: 1 }),
      event('available → reserved', 19, { orderNo: 'ORD-8' }),
      event('reserved → sold', 20, { orderNo: 'ORD-8' }),
      event('available → removed', 20),
      event('cooking → available', 21),
    ],
  };
  const { history, live } = productionBoard([display], [order]);
  assert.equal(history.reduce((n, r) => n + r.qty, 0), 3);
  const removed = history.find(r => r.removed);
  assert.ok(removed);
  assert.equal(removed.removedQty, 1);
  assert.equal(dayKey(removed.at), '2026-12-20');
  const lots = history.filter(r => !r.removed);
  assert.equal(lots[1].reverted, 1);
  assert.equal(dayKey(lots[2].at), '2026-12-18');
  assert.equal(lots[2].stock['sold/ORD-8'], 1);
  assert.equal(lots[2].stock.removed, 1);
  assert.equal(live.length, 1);
  assert.equal(dayKey(live[0].at), '2026-12-21');
});

test('one display batch can be shared between a reservation and available stock', () => {
  const display = { ...batch, pending: 0, orderId: null, available: 2, reserved: { a: 1 },
    createdAt: order.createdAt, orderNumbers: { a: order.orderNo } };
  const { live } = productionBoard([display], [order]);
  assert.equal(live.length, 2);
  assert.equal(live.find(r => r.stage === 'reserved').order, order);
  assert.equal(live.find(r => r.stage === 'available').qty, 2);
});

test('cancellation keeps detached cooking visible and records a reversal without a completion', () => {
  const board = productionBoard([{ ...batch, orderId: null, pending: 0, cooking: 1,
    cancelledOrderNo: order.orderNo, history: [{ action: 'Order cancelled', qty: 2,
      at: order.createdAt, orderId: order._id, orderNo: order.orderNo }] }], [order]);
  assert.equal(board.baking[0].batch.cancelledOrderNo, order.orderNo);
  assert.equal(board.history[0].order, order);
  assert.equal(board.history[0].reverted, 2);
  assert.equal(board.history[0].qty, 0);
  assert.equal(board.live.length, 0);
});

test('receipt keeps the original creator and final delivery actor, excluding edits and reversals', () => {
  const history = [
    { action: 'Created', status: 'pending', by: 'Long Staff Member Name' },
    { status: 'ready' }, { status: 'delivered', by: 'First' }, { status: 'ready' },
    { status: 'delivered', by: 'Final', at: '2026-12-20T19:00:00Z' },
    { status: 'delivered', action: 'Edited', by: 'Editor' },
  ];
  const lines = receiptActivity({ ...order, history, status: 'delivered' });
  assert.equal(lines.length, 2);
  assert.equal(lines[0].date, '19 Dec 2026');
  assert.equal(lines[0].actor, 'Long Staff Member Name');
  assert.equal(lines[1].date, '21 Dec 2026');
  assert.equal(lines[1].actor, 'Final');
  const cancelled = receiptActivity({ ...order, status: 'cancelled', history: [
    history[0], { status: 'cancelled', by: 'Asha', at: order.createdAt },
  ] });
  assert.deepEqual(cancelled[1], { ...lines[0], label: 'Cancelled', actor: 'Asha' });
});

test('takeaway can be placed and delivered by the same person in one event', () => {
  const history = [{ action: 'Created', status: 'delivered', by: 'Asha', at: order.createdAt }];
  const lines = receiptActivity({ ...order, history, status: 'delivered' });
  assert.equal(lines.length, 2);
  for (const line of lines) {
    assert.equal(line.date, '19 Dec 2026');
    assert.equal(line.actor, 'Asha');
  }
});

test('kitchen and order tables use the same milestones and shop clock', () => {
  const actions = ['Requested', 'pending → cooking', 'cooking → reserved', 'reserved → sold', 'Order cancelled'];
  const history = actions.map(action => ({ action, at: order.createdAt, by: 'Asha', qty: 2 }));
  const rows = kitchenActivity({ orderNo: 'ORD-8', history });
  assert.deepEqual(rows.map(row => row.label), ['Order placed', 'Started preparing', 'Ready', 'Delivered', 'Cancelled']);
  assert.equal(rows[0].details, 'ORD-8');
  assert.equal(rows[2].details, 'For order');
  assert.equal(rows[2].actor, 'Asha');
  assert.equal(rows[2].qty, 2);
  assert.equal(rows[2].time, orderActivity(order)[0].time);
});

test('display requests and rework keep their context without inventing orders', () => {
  const rows = kitchenActivity({ history: [
    { action: 'Requested', due: '2026-12-22 5:30 PM' },
    { action: 'cooking → available', qty: 5 },
    { action: 'available → cancelled', reworkId: 'new', reason: 'Fix icing' },
  ] });
  assert.equal(rows[0].label, 'Cake requested');
  assert.match(rows[0].details, /5:30 PM/);
  assert.equal(rows[1].details, 'For display');
  assert.equal(rows[2].label, 'Back to Making');
  assert.equal(rows[2].details, 'Fix icing');
  assert.deepEqual(kitchenActivity({}), []);
});

test('active orders count once per order and become delayed only after delivery time', () => {
  const scheduled = { ...order, status: 'ready', items: [{ qty: 4 }, { qty: 2 }] };
  const asap = { ...order, status: 'pending', time: 'ASAP' };
  const active = [scheduled, asap, { status: 'delivered' }, { status: 'cancelled' }].filter(isActiveOrder);
  assert.equal(active.length, 2);
  const due = pickupAt(scheduled);
  assert.equal(orderTiming(scheduled, due).overdue, false);
  const rows = deliveryList(active, due + 1);
  assert.equal(rows[0].order, scheduled);
  assert.deepEqual(rows.map(row => row.overdue), [true, false]);
});

test('order numbers use server values and never invent missing numbers', () => {
  assert.equal(displayOrderNumber({ orderNumber: 1000 }), '1000');
  assert.equal(displayOrderNumber({ orderNo: 'ORD-101' }), '101');
  assert.equal(displayOrderNumber({}), '—');
});

test('Orders shows the backend number with a hash and accepts full or short searches', () => {
  const row = { orderNo: 'ORD-1000', orderNumber: 1000 };
  assert.equal(orderReference(row), '#1000');
  assert.equal(orderReference({ orderNumber: 101 }), '#101');
  assert.equal(orderReference({ orderNo: 'ORD-507f1f77bcf86cd799439011' }), '—');
  for (const q of ['ORD-1000', 'ord-1000', '1000', '#1000']) assert.ok(matchesOrderReference(row, q));
  assert.equal(matchesOrderReference(row, '#1001'), false);
});

test('opening stock transfers preserve age and are distinct from production', () => {
  const createdAt = new Date(now - 3600000).toISOString();
  const at = new Date(now).toISOString();
  const source = { ...batch, orderId: null, pending: 0, createdAt, available: 1,
    history: [{ action: 'available → transferred', destination: 'new', qty: 2, by: 'Chef', at }] };
  const incoming = { ...source, _id: 'new-b', available: 2, location: 'new',
    history: [{ action: 'Received', destination: 'new', qty: 2, by: 'Chef', at }] };
  const { live, history } = productionBoard([source, incoming], []);
  assert.deepEqual(live.map(r => r.qty), [1, 2]);
  assert.ok(live.every(r => r.at === Date.parse(createdAt)));
  assert.equal(history.length, 1);
  assert.equal(history[0].transfer, 'Main → New');
  assert.equal(history[0].moved, 2);
  assert.equal(kitchenActivity(incoming)[0].label, 'Main → New');
});

test('shop filters keep legacy orders in Main and show the saved origin', () => {
  const rows = [{}, { location: 'main' }, { location: 'new' }];
  assert.deepEqual(rows.map(orderShopName), ['Main', 'Main', 'New']);
  assert.deepEqual(rows.filter(row => inShop(row, 'main')), rows.slice(0, 2));
  assert.deepEqual(rows.filter(row => inShop(row, 'new')), [rows[2]]);
  assert.ok(rows.every(row => inShop(row, 'all')));
});

test('chiller audit and display removals appear in history separately', () => {
  const at = new Date(now).toISOString();
  const audited = {
    ...batch, _id: 'aud-1', pending: 0, orderId: null, available: 0,
    history: [
      { action: 'available → removed', qty: 2, by: 'Manager', at, reason: 'Audit: Expired', auditId: 'a1' },
    ],
  };
  const displayRemoved = {
    ...batch, _id: 'rem-1', pending: 0, orderId: null, available: 1,
    history: [
      { action: 'available → removed', qty: 1, by: 'Chef', at, reason: 'Damaged' },
    ],
  };
  const { history } = productionBoard([audited, displayRemoved], []);
  assert.equal(history.length, 2);
  const auditRow = history.find(r => r.batch._id === 'aud-1');
  const displayRow = history.find(r => r.batch._id === 'rem-1');
  assert.equal(auditRow.removed, true);
  assert.equal(auditRow.removedFromAudit, true);
  assert.equal(auditRow.removedQty, 2);
  assert.equal(auditRow.removedReason, 'Audit: Expired');
  assert.equal(displayRow.removed, true);
  assert.equal(displayRow.removedFromAudit, false);
  assert.equal(displayRow.removedQty, 1);
  assert.equal(displayRow.removedReason, 'Damaged');
  assert.equal(kitchenActivity(audited)[0].label, 'Removed in audit');
  assert.equal(kitchenActivity(displayRemoved)[0].label, 'Removed from display');
  const sections = sectionsFor(history, 'history', now, {}, false);
  assert.equal(sections[0].qty, 3);
});

test('cancelled display requests appear in history without adding ready cakes', () => {
  const display = { ...batch, pending: 0, orderId: null, history: [{
    action: 'pending → cancelled', qty: 2, requestCancelled: true, by: 'Chef',
    at: new Date(now).toISOString(), reason: 'Duplicate',
  }] };
  const board = productionBoard([display], []);
  assert.equal(board.baking.length + board.live.length, 0);
  assert.equal(board.history[0].requestCancelled, true);
  assert.equal(board.history[0].reverted, 2);
  assert.equal(kitchenActivity(display)[0].label, 'Request cancelled');
});

test('new and previously flagged extra sales each have one history entry', () => {
  for (const legacy of [{}, { needsReview: true }]) {
    const sale = { ...batch, ...legacy, pending: 0, overrideReason: 'Extra bake',
      recordedByName: 'Chef', history: [
        { action: 'pending → reserved', orderNo: order.orderNo, qty: 1, at: order.createdAt },
        { action: 'Stock override', qty: 1, at: order.createdAt },
        { action: 'reserved → sold', orderNo: order.orderNo, qty: 1, at: order.createdAt },
      ] };
    const board = productionBoard([sale], [order]);
    assert.equal(board.live.length, 0);
    assert.equal(board.history.length, 1);
    assert.equal(board.history[0].extraSale, true);
    assert.equal(board.history[0].order, order);
    assert.equal(board.history[0].exits[0].label, 'delivered');
  }
});

test('only routed reservations appear alongside display stock in transfers', () => {
  const main = { ...batch, location: 'main', pending: 0, available: 1,
    reserved: { a: 2, other: 1 }, transferOrderId: 'a', orderNumbers: { a: order.orderNo } };
  const rows = transferRows([main]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].limit, 1);
  assert.equal(rows[1].limit, 2);
  assert.equal(rows[1].reservationNo, order.orderNo);
  assert.notEqual(rows[0].rowKey, rows[1].rowKey);
  assert.deepEqual(transferRows([{ ...main, location: 'new', available: 0 }]), []);
});
