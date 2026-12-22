export const COLLECTED_STATUSES = ['delivered', 'completed', 'served'];
const PAGE_SIZE = 25;

function getOrderTimestamp(order) {
  if (COLLECTED_STATUSES.includes(order.status)) {
    const deliveredEntry = [...(order.history || [])]
      .reverse()
      .find((entry) => !['Payment recorded', 'Refund recorded', 'Edited'].includes(entry?.action) && COLLECTED_STATUSES.includes(String(entry?.status || '').toLowerCase()));
    if (deliveredEntry?.at) return deliveredEntry.at;
  }
  return order.deliveredAt || order.createdAt || order.startTime;
}

export function summarizeOrders(orders, range, dateISO) {
  const inPeriod = [];
  const days = new Map();
  let collectedTotal = 0;
  let pendingTotal = 0;

  for (const order of orders) {
    if (order.status === 'cancelled') continue;
    const ts = new Date(getOrderTimestamp(order)).getTime();
    if (!Number.isFinite(ts)) continue;
    const iso = dateISO(ts);
    if (iso < range.startISO || iso > range.endISO) continue;
    inPeriod.push({ ...order, _periodTs: ts, _periodISO: iso });
    const day = days.get(iso) ?? { count: 0, collectedCount: 0, collectedTotal: 0 };
    day.count++;
    const amount = Number(order.total) || 0;
    if (COLLECTED_STATUSES.includes(order.status)) {
      day.collectedCount++;
      day.collectedTotal += amount;
      collectedTotal += amount;
    } else {
      pendingTotal += amount;
    }
    days.set(iso, day);
  }

  // Stable ordering keeps equal timestamps on the same pages after a refresh.
  inPeriod.sort((a, b) => b._periodTs - a._periodTs || String(b._id).localeCompare(String(a._id)));
  const collected = inPeriod.filter(o => COLLECTED_STATUSES.includes(o.status));
  return {
    inPeriod, collected, days, collectedTotal, pendingTotal,
    pendingCount: inPeriod.length - collected.length,
    avgOrder: collected.length ? Math.round(collectedTotal / collected.length) : 0,
  };
}

export function financePage(orders, requested) {
  const pages = Math.max(1, Math.ceil(orders.length / PAGE_SIZE));
  const page = Math.max(1, Math.min(requested, pages));
  const offset = (page - 1) * PAGE_SIZE;
  const rows = orders.slice(offset, offset + PAGE_SIZE);
  return { page, pages, rows, first: rows.length ? offset + 1 : 0, last: offset + rows.length };
}

// Cash flow follows receipt time, even when pickup is in a different period.
export function paymentSummary(orders, range, dateISO) {
  const result = { cash: 0, upi: 0, card: 0, refunds: 0, net: 0, outstanding: 0, refundDue: 0, discounts: 0, gross: 0 };
  const within = at => {
    const day = dateISO(new Date(at).getTime());
    return day >= range.startISO && day <= range.endISO;
  };
  for (const order of orders) {
    result.outstanding += Math.round((order.balanceDue || 0) * 100);
    result.refundDue += Math.round((order.refundDue || 0) * 100);
    if (COLLECTED_STATUSES.includes(order.status) && within(getOrderTimestamp(order))) {
      result.gross += Math.round((order.subtotal ?? order.total) * 100);
      result.discounts += Math.round((order.discount?.amount || 0) * 100);
    }
    for (const payment of order.payments || []) {
      if (!within(payment.createdAt)) continue;
      const amount = Math.round(payment.amount * 100);
      if (payment.type === 'refund') {
        result.refunds += amount;
        result.net -= amount;
      } else {
        result[payment.method] += amount;
        result.net += amount;
      }
    }
  }
  return Object.fromEntries(Object.entries(result).map(([key, value]) => [key, value / 100]));
}
