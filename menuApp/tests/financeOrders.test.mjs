import assert from 'node:assert/strict';
import test from 'node:test';
import { financePage, summarizeOrders, paymentSummary } from '../src/financeOrders.js';

const zone = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' });
const month = { startISO: '2026-12-01', endISO: '2026-12-31' };
const orders = Array.from({ length: 1000 }, (_, i) => ({
  _id: String(i),
  status: i % 5 === 0 ? 'pending' : 'delivered',
  createdAt: Date.UTC(2026, 11, i % 31 + 1, 9),
  total: 150,
}));

test('1,000 orders span 40 pages without duplicates or changes to monthly and daily totals', () => {
  const summary = summarizeOrders(orders, month, zone.format);
  assert.equal(summary.collectedTotal, 120000);
  assert.equal(summary.pendingTotal, 30000);
  assert.equal(summary.days.size, 31);
  assert.equal(summary.days.get('2026-12-31').count, 32);
  assert.equal(summary.days.get('2026-12-31').collectedTotal, 25 * 150);
  for (const list of [summary.inPeriod, summary.collected]) {
    const ids = new Set();
    const count = list === summary.inPeriod ? 40 : 32;
    for (let page = 1; page <= count; page++) {
      const result = financePage(list, page);
      assert.equal(result.pages, count);
      assert.equal(result.first, page * 25 - 24);
      assert.equal(result.last, page * 25);
      assert.equal(result.rows.length, 25);
      result.rows.forEach(order => ids.add(order._id));
    }
    assert.equal(ids.size, list.length);
  }
  const refreshed = summarizeOrders([...orders].reverse(), month, zone.format);
  assert.deepEqual(financePage(summary.inPeriod, 23), financePage(refreshed.inPeriod, 23));
});

test('page boundaries clamp after removals and on empty periods', () => {
  const result = financePage(orders.slice(0, 51), 40);
  assert.equal(result.page, 3);
  assert.equal(result.first, 51);
  assert.equal(result.rows.length, 1);
  assert.equal(financePage(orders.slice(0, 25), 2).pages, 1);
  assert.equal(financePage([], 40).page, 1);
  assert.equal(financePage([], 1).rows.length, 0);
});

test('collections use delivery time at IST month boundaries and exclude cancellations', () => {
  const delivered = { ...orders[1], createdAt: '2026-11-15', history: [
    { status: 'delivered', at: '2026-11-30T18:30:00Z' },
  ] };
  const summary = summarizeOrders([delivered, { ...orders[2], status: 'cancelled' },
    { ...orders[3], createdAt: '2026-12-31T18:30:00Z' }], month, zone.format);
  assert.deepEqual(summary.inPeriod.map(o => o._id), ['1']);
  assert.equal(summary.collectedTotal, 150);
});


test('payments and refunds follow transaction dates independently of delivery', () => {
  const summary = paymentSummary([
    { status: 'cancelled', payments: [
      { method: 'upi', amount: 100, createdAt: '2026-11-30T18:30:00Z' },
      { type: 'refund', method: 'upi', amount: 100, createdAt: '2026-12-15' },
    ] },
    { status: 'pending', balanceDue: 40, payments: [
      { method: 'cash', amount: 60, createdAt: '2026-12-15' },
      { method: 'upi', amount: 30, createdAt: '2027-01-01' },
    ] },
    { status: 'delivered', subtotal: 120, total: 100, discount: { amount: 20 }, createdAt: '2026-12-15' },
  ], month, zone.format);
  assert.deepEqual(summary, { cash: 60, upi: 100, card: 0, refunds: 100, net: 60,
    outstanding: 40, refundDue: 0, gross: 120, discounts: 20 });
});

test('a later payment does not move the delivery date', () => {
  const sale = { ...orders[1], history: [
    { status: 'delivered', action: 'Status changed', at: '2026-12-15' },
    { status: 'delivered', action: 'Payment recorded', at: '2027-01-01' },
  ] };
  assert.equal(summarizeOrders([sale], month, zone.format).collectedTotal, 150);
});
