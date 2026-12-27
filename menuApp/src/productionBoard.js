export function displayOrderNumber(order) {
  const number = order?.orderNumber ?? order?.orderNo?.replace(/^ORD-/i, '');
  return /^\d{1,23}$/.test(number) ? String(number) : '—';
}

export function orderReference(order) {
  const number = displayOrderNumber(order);
  return number === '—' ? number : '#' + number;
}

export function matchesOrderReference(order, query) {
  const term = query.trim().replace(/^(?:#|ORD-)/i, '');
  return !!term && displayOrderNumber(order).includes(term);
}

// Lavino's shop clock is IST, including when a staff phone is in another zone.
const minute = 60000;
export const finishBeforePickup = 30;
const offset = 330 * minute;
const months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const dayFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
const clock = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });
export const dayKey = ms => new Date(ms + offset).toISOString().slice(0, 10);
export const timeLabel = ms => clock.format(ms);
export const dateLabel = (ms, now) => {
  const key = dayKey(ms);
  const prefix = key === dayKey(now) ? 'Today · '
    : key === dayKey(now + 86400000) ? 'Tomorrow · '
    : key === dayKey(now - 86400000) ? 'Yesterday · ' : '';
  return prefix + dayFormat.format(ms);
};

export function pickupDay(order) {
  const date = (order.date || '').trim().toLowerCase();
  if (/^\d{4}-\d\d-\d\d$/.test(date)) return date;
  const created = Date.parse(order.createdAt || order.startTime) || Date.now();
  if (date === 'tomorrow') return dayKey(created + 86400000);
  // Older orders stored e.g. "Tue 5-Jan" or "Tue 5 Jan".
  const match = date.match(/(\d{1,2})[ -]+([a-z]{3})[a-z]*(?:[ ,_-]+(\d{4}))?/);
  if (!match) return dayKey(created);
  const month = months.indexOf(match[2]);
  if (month < 0) return dayKey(created);
  const year = Number(match[3] || dayKey(created).slice(0, 4));
  const candidate = dayKey(Date.UTC(year, month, Number(match[1])));
  return !match[3] && candidate < dayKey(created) ? dayKey(Date.UTC(year + 1, month, Number(match[1]))) : candidate;
}

function parseSlot(day, time) {
  const parts = time?.trim().match(/^(\d{1,2}):(\d{2})\s*(am|pm)?$/i);
  if (!parts) return null;
  let h = Number(parts[1]);
  if (parts[3]) h = h % 12 + (/pm/i.test(parts[3]) ? 12 : 0);
  const ms = Date.parse(day + 'T00:00:00+05:30') + (h * 60 + Number(parts[2])) * minute;
  return Number.isFinite(ms) ? ms : null;
}

export function pickupAt(order) {
  return scheduledAt(order) ?? (Date.parse(order.createdAt || order.startTime) || 0);
}

export function remaining(ms, now) {
  const mins = Math.ceil(Math.abs(ms - now) / minute);
  const value = mins >= 1440 ? Math.floor(mins / 1440) + 'd ' + Math.floor(mins % 1440 / 60) + 'h'
    : mins >= 60 ? Math.floor(mins / 60) + 'h ' + mins % 60 + 'm' : mins + 'm';
  return value + (ms < now ? ' overdue' : ' left');
}

export function immediateToday(order, now) {
  return (!order.time || order.time === 'ASAP') && pickupDay(order) === dayKey(now);
}

export function placedAt(order) {
  return Date.parse(order.createdAt || order.startTime) || 0;
}

export function scheduledAt(order) {
  return parseSlot(pickupDay(order), order.time);
}

export function isActiveOrder(order) {
  return !['delivered', 'cancelled'].includes(order.status);
}

export function orderTiming(order, now) {
  const due = scheduledAt(order);
  if (due === null) {
    const placed = placedAt(order);
    return { overdue: false, rank: 1, sortTime: -placed, group: placed ? 'ASAP · ' + dateLabel(placed, now) : 'ASAP' };
  }
  const overdue = due < now;
  return {
    overdue,
    rank: overdue ? 0 : 2,
    sortTime: due,
    group: (overdue ? 'Overdue · ' : '') + dateLabel(due, now),
  };
}

export function deliveryList(orders, now) {
  return orders.map(order => ({ order, ...orderTiming(order, now) }))
    .sort((a, b) => a.rank - b.rank || a.sortTime - b.sortTime || placedAt(a.order) - placedAt(b.order));
}

export function deliveryLabel(order) {
  const due = scheduledAt(order);
  return due === null ? 'ASAP' : dayFormat.format(due) + ' · ' + timeLabel(due);
}

const activityLabels = {
  pending: 'Order placed', cooking: 'Started preparing', ready: 'Ready',
  delivered: 'Delivered', cancelled: 'Cancelled',
};

const kitchenLabels = {
  'pending → cooking': activityLabels.cooking,
  'cooking → pending': 'Preparation reset',
  'cooking → available': activityLabels.ready,
  'cooking → reserved': activityLabels.ready,
  'pending → reserved': activityLabels.ready,
  'pending → sold': activityLabels.delivered,
  'reserved → cooking': 'Back to Making',
  'available → cooking': 'Back to Making',
  'available → reserved': 'Kept for order',
  'reserved → available': 'Back on display',
  'reserved → sold': activityLabels.delivered,
  'sold → reserved': 'Delivery undone',
  'sold → available': 'Returned to display',
  'available → removed': 'Removed from display',
  'pending → cancelled': activityLabels.cancelled,
  'cooking → cancelled': activityLabels.cancelled,
  'Order cancelled': activityLabels.cancelled,
  'Assigned to order': 'Added to order',
  'Pickup changed': 'Pickup time changed',
  'Split for order': 'Set aside for order',
};

export function kitchenActivity(batch) {
  return (batch.history || []).map(event => {
    const { action, at, by, qty, reason, due } = event;
    const orderNo = event.orderNo || (action === 'Requested' && batch.orderNo);
    let label = kitchenLabels[action] || action;
    if (action === 'Requested') label = orderNo || batch.orderId ? activityLabels.pending : 'Cake requested';
    if (action === 'Received' || action === 'available → transferred' || action === 'reserved → transferred') {
      label = event.destination === 'new' ? 'Main → New' : 'New → Main';
    }
    if (event.requestCancelled) label = 'Request cancelled';
    if (event.reworkId) label = 'Back to Making';
    if (action === 'available → removed' && (event.auditId || /^audit:/i.test(String(reason || '').trim()))) {
      label = 'Removed in audit';
    }
    const destination = action === 'cooking → available' ? 'For display'
      : action === 'cooking → reserved' ? 'For order' : null;
    return {
      ...activityRow(label, at, by),
      qty,
      details: [orderNo, destination, due && 'Due ' + due, reason].filter(Boolean).join(' · '),
    };
  });
}

export function orderActivity(order) {
  const history = order.history || [];
  const created = history.find(entry => entry.action === 'Created');
  const events = [{ label: activityLabels.pending, at: order.createdAt || created?.at || order.startTime }];
  let previous = 'pending';
  for (const entry of history) {
    const status = entry.status || entry.action?.toLowerCase();
    if (!activityLabels[status] || status === previous) continue;
    events.push({ label: status === 'pending' ? 'Preparation reset' : activityLabels[status], at: entry.at });
    previous = status;
  }
  if (order.status !== previous && activityLabels[order.status] && order.status !== 'pending') {
    events.push({ label: activityLabels[order.status], at: order.status === 'delivered' ? order.deliveredAt : undefined });
  }
  return events.map(({ label, at }) => activityRow(label, at));
}

function activityRow(label, at, actor) {
  const ms = Date.parse(at);
  return {
    label,
    date: Number.isFinite(ms) ? dayFormat.format(ms) : '—',
    time: Number.isFinite(ms) ? timeLabel(ms) : '—',
    actor,
  };
}

// Replay movements in completion order. A later sale changes the disposition,
// never the production date. Undo removes only the corrected quantity.
export function completedLots(batch) {
  const lots = [];
  for (const [index, e] of (batch.history || []).entries()) {
    const [src, dest] = e.action.split(' → ');
    if (!dest) continue;
    const bucket = stage => ['reserved', 'sold'].includes(stage) ? stage + '/' + e.orderNo : stage;
    if (['pending', 'cooking'].includes(src) && ['available', 'reserved', 'sold'].includes(dest)) {
      lots.push({ index, at: Date.parse(e.at), by: e.by, qty: e.qty, reverted: 0, exits: [], stock: { [bucket(dest)]: e.qty } });
    } else if (['available', 'reserved', 'sold'].includes(src)) {
      let n = e.qty;
      // Manual corrections target the selected chiller card. Sales use FIFO.
      const selected = e.completion == null ? null : lots.find(lot => lot.index === e.completion);
      const candidates = selected ? [selected, ...lots.filter(lot => lot !== selected)] : lots;
      for (const lot of candidates) {
        const take = Math.min(n, lot.stock[bucket(src)] || 0);
        if (!take) continue;
        lot.stock[bucket(src)] -= take;
        if (dest === 'sold' || dest === 'removed') {
          lot.exits.push({ qty: take, at: Date.parse(e.at), order: e.orderNo,
            label: dest === 'sold' ? 'delivered' : 'removed' });
        } else if (src === 'sold') {
          let returned = take;
          for (const exit of lot.exits) {
            if (exit.order !== e.orderNo) continue;
            const count = Math.min(returned, exit.qty);
            exit.qty -= count;
            returned -= count;
          }
          lot.exits = lot.exits.filter(exit => exit.qty);
        }
        if (dest === 'cooking' || e.reworkId) {
          lot.qty -= take;
          lot.reverted += take;
        } else {
          lot.stock[bucket(dest)] = (lot.stock[bucket(dest)] || 0) + take;
        }
        n -= take;
        if (!n) break;
      }
    }
  }
  return lots;
}

export function transferRows(batches) {
  return batches.flatMap(b => {
    const rows = [];
    if (b.available > 0) rows.push({ ...b, rowKey: b._id, limit: b.available });
    const owner = b.transferOrderId;
    if (owner && b.location === 'main' && b.reserved?.[owner] > 0) {
      rows.push({ ...b, rowKey: b._id + '/' + owner, reservation: owner,
        reservationNo: b.orderNumbers?.[owner] || b.orderNo, limit: b.reserved[owner] });
    }
    return rows;
  });
}

export function productionBoard(batches, orders) {
  const byId = new Map(orders.map(o => [o._id, o]));
  const baking = [], live = [], history = [];
  for (const batch of batches) {
    const order = byId.get(batch.orderId);
    const pickup = order && pickupAt(order);
    const target = !order && batch.due && parseSlot(batch.due.slice(0, 10), batch.due.slice(11));
    const asap = !order?.time || order.time === 'ASAP';
    const due = target || (order ? pickup - (asap ? 0 : finishBeforePickup) * minute : Date.parse(batch.createdAt));
    for (const stage of ['cooking', 'pending']) {
      if (batch[stage]) baking.push({ id: batch._id + stage, batch, order, stage, at: due,
        qty: batch[stage], timed: Boolean(target || (order && !asap)), pickup });
    }
    for (const [index, e] of (batch.history || []).entries()) {
      if (e.action === 'available → transferred' || e.action === 'reserved → transferred') {
        history.push({ id: batch._id + '/transfer/' + index, batch, stage: 'history',
          transfer: e.destination === 'new' ? 'Main → New' : 'New → Main',
          at: Date.parse(e.at), by: e.by, moved: e.qty, exits: [], stock: {} });
      }
      if (e.action === 'available → removed') {
        const rawReason = String(e.reason || '').trim();
        const isAudit = Boolean(e.auditId) || /^audit:/i.test(rawReason);
        history.push({
          id: batch._id + '/removed/' + index,
          batch,
          order,
          stage: 'history',
          removed: true,
          removedFromAudit: isAudit,
          removedReason: rawReason,
          auditId: e.auditId,
          at: Date.parse(e.at),
          by: e.by,
          qty: 0,
          removedQty: e.qty,
          exits: [],
          stock: {},
        });
      }
      if (e.action !== 'Order cancelled' && !e.requestCancelled) continue;
      history.push({ id: batch._id + '/cancel/' + index, batch, order: byId.get(e.orderId),
        stage: 'history', at: Date.parse(e.at), by: e.by, qty: 0, reverted: e.qty,
        cancelled: true, requestCancelled: e.requestCancelled, orderNo: e.orderNo, exits: [], stock: {} });
    }
    const lots = completedLots(batch);
    for (const lot of lots) {
      const extraSale = Boolean(batch.overrideReason) && batch.history[lot.index].action === 'pending → reserved';
      history.push({ ...lot, extraSale, id: batch._id + '/' + lot.index, batch, order, stage: 'history' });
    }
    // The quantities on the server are authoritative even for imported batches.
    const addLive = (qty, owner) => {
      const stage = owner ? 'reserved' : 'available';
      const bucket = owner ? 'reserved/' + batch.orderNumbers?.[owner] : stage;
      let left = qty;
      function add(n, lot) {
        live.push({ id: [batch._id, bucket, lot?.index].join('/'), batch, order: byId.get(owner),
          completion: lot?.index, at: lot?.at || Date.parse(batch.createdAt), by: lot?.by, qty: n, stage, owner });
        left -= n;
      }
      for (const lot of lots) {
        const n = Math.min(left, lot.stock[bucket] || 0);
        if (n) add(n, lot);
      }
      if (left) add(left);
    };
    if (batch.available) addLive(batch.available);
    for (const [owner, n] of Object.entries(batch.reserved || {})) addLive(n, owner);
  }
  baking.sort((a, b) => a.at - b.at);
  live.sort(
    (a, b) =>
      String(a.batch?.name || '').localeCompare(String(b.batch?.name || '')) ||
      String(a.batch?.variant || '').localeCompare(String(b.batch?.variant || '')) ||
      a.at - b.at
  );
  history.sort((a, b) => b.at - a.at);
  return { baking, live, history };
}

export function sectionsFor(rows, tab, now, expanded, focused) {
  if (tab === 'live') {
    if (!rows.length) return [];
    const qty = rows.reduce((n, r) => n + (r.qty || 0), 0);
    const open = Boolean(focused) || expanded.chiller !== false;
    const data = open ? rows : [];
    const lines = data.filter((_, i) => i % 2 === 0).map((row, i) => [row, data[i * 2 + 1]]);
    return [{ key: 'chiller', title: 'Chiller stock', qty, open, data: lines }];
  }
  const groups = new Map();
  for (const row of rows) {
    const ms = Number.isFinite(row.at) ? row.at : now;
    const hasDeadline = row.timed || (row.order && !immediateToday(row.order, now));
    const overdue = tab === 'baking' && hasDeadline && ms < now;
    const key = overdue ? 'overdue' : dayKey(ms);
    if (!groups.has(key)) groups.set(key, { key, title: overdue ? 'Overdue' : dateLabel(ms, now), qty: 0, data: [] });
    const section = groups.get(key);
    section.qty += row.qty || row.reverted || row.moved || row.removedQty || 0;
    section.data.push(row);
  }
  return [...groups.values()].sort((a, b) => {
    if (a.key === 'overdue') return -1;
    if (b.key === 'overdue') return 1;
    return (tab === 'baking' ? 1 : -1) * a.key.localeCompare(b.key);
  }).map(section => {
    const open = Boolean(focused) || expanded[section.key] !== false;
    const data = open ? section.data : [];
    const lines = tab === 'live' ? data.filter((_, i) => i % 2 === 0).map((row, i) => [row, data[i * 2 + 1]]) : data;
    return { ...section, open, data: lines };
  });
}

export function receiptActivity(order) {
  const history = order.history || [];
  const created = history.find(entry => entry.action === 'Created');
  let finalEvent;
  for (const entry of history) {
    if (!entry.status) continue;
    // Subsequent edits also carry the current status. Keep the actual transition.
    if (entry.status !== order.status) finalEvent = undefined;
    else if (!finalEvent && entry.action !== 'Edited') finalEvent = entry;
  }
  function line(label, at, actor) {
    return activityRow(label, at, actor?.trim() || 'Name unavailable');
  }
  const creator = created?.by === 'Online customer' && order.name
    ? order.name + ' (online)' : created?.by;
  const lines = [line('Order placed', order.createdAt || created?.at, creator)];
  if (order.status === 'delivered') {
    lines.push(line('Delivered', finalEvent?.at || order.deliveredAt, finalEvent?.by));
  } else if (order.status === 'cancelled') {
    lines.push(line('Cancelled', finalEvent?.at || order.cancelledAt, finalEvent?.by));
  }
  return lines;
}

export function inShop(order, shop) {
  return shop === 'all' || (order.location || 'main') === shop;
}

export function orderShopName(order) {
  return order.location === 'new' ? 'New' : 'Main';
}
