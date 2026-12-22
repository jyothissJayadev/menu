import test from 'node:test';
import assert from 'node:assert/strict';
import { canViewOrderHistory, deliveryControl, hasFullWorkspace } from '../src/staffAccess.js';

test('Staff and unresolved accounts only get the restricted workspace', () => {
  for (const role of ['staff', undefined, null, 'unknown']) {
    assert.equal(hasFullWorkspace(role), false);
  }
});

test('existing manager, admin and chef screens stay accessible', () => {
  for (const role of ['admin', 'manager', 'chef']) assert.equal(hasFullWorkspace(role), true);
});

test('Staff can view past orders without gaining kitchen history or catalog access', () => {
  assert.equal(canViewOrderHistory('staff'), true);
  assert.equal(hasFullWorkspace('staff'), false);
  for (const role of ['admin', 'chef', 'manager']) assert.equal(canViewOrderHistory(role), true);
  assert.equal(canViewOrderHistory(undefined), false);
});

test('Staff see delivery before readiness and can slide only when ready', () => {
  for (const status of ['pending', 'cooking', 'preparing']) {
    assert.equal(deliveryControl('staff', status), 'waiting');
    assert.equal(deliveryControl('manager', status), null);
  }
  for (const role of ['staff', 'manager', 'chef', 'admin']) {
    assert.equal(deliveryControl(role, 'ready'), 'enabled');
    assert.equal(deliveryControl(role, 'delivered'), null);
    assert.equal(deliveryControl(role, 'cancelled'), null);
  }
});
