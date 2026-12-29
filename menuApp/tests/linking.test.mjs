import test from 'node:test';
import assert from 'node:assert/strict';
import { getPathFromState, getStateFromPath } from '@react-navigation/core';
import { createLinkingConfig, formatDocumentTitle } from '../src/navigation/linking.js';

test('full workspace routes map bidirectionally to clean web paths', () => {
  const config = createLinkingConfig(true);
  const cases = [
    ['/orders', 'Orders', { section: undefined }, '/orders'],
    ['/orders/history', 'Orders', { section: 'history' }, '/orders/history'],
    ['/kitchen', 'Kitchen', { stage: undefined }, '/kitchen'],
    ['/kitchen/baking', 'Kitchen', { stage: 'baking' }, '/kitchen/baking'],
    ['/kitchen/history', 'Kitchen', { stage: 'history' }, '/kitchen/history'],
    ['/catalog', 'Edit', { section: undefined }, '/catalog'],
    ['/catalog/menu', 'Edit', { section: 'menu' }, '/catalog/menu'],
    ['/catalog/stock', 'Edit', { section: 'stock' }, '/catalog/stock'],
    ['/catalog/finance', 'Edit', { section: 'finance' }, '/catalog/finance'],
    ['/catalog/customers', 'Edit', { section: 'customers' }, '/catalog/customers'],
    ['/catalog/unknown', 'Edit', { section: undefined }, '/catalog'],
    ['/account', 'Account', undefined, '/account'],
  ];

  for (const [url, expectedName, expectedParams, expectedPath] of cases) {
    const state = getStateFromPath(url, config);
    assert.ok(state, `Expected route state for ${url}`);
    assert.equal(state.routes[0].name, expectedName);
    assert.deepEqual(state.routes[0].params, expectedParams);
    assert.equal(getPathFromState(state, config), expectedPath);
  }
});

test('restricted staff linking omits catalog routes', () => {
  const config = createLinkingConfig(false);
  assert.equal(getStateFromPath('/catalog/menu', config), undefined);
  assert.equal(getStateFromPath('/orders', config)?.routes[0].name, 'Orders');
  assert.equal(getStateFromPath('/kitchen', config)?.routes[0].name, 'Kitchen');
  assert.equal(getStateFromPath('/account', config)?.routes[0].name, 'Account');
});

test('clearing orderId with undefined produces a clean path', () => {
  const config = createLinkingConfig(true);
  assert.equal(
    getPathFromState({ routes: [{ name: 'Orders', params: { section: undefined, orderId: undefined } }] }, config),
    '/orders'
  );
  assert.equal(
    getPathFromState({ routes: [{ name: 'Kitchen', params: { stage: 'baking', orderId: undefined } }] }, config),
    '/kitchen/baking'
  );
});

test('document title reflects active route and staff role', () => {
  assert.equal(formatDocumentTitle({}, { name: 'Orders' }, true), 'Orders · Lavino');
  assert.equal(formatDocumentTitle({}, { name: 'Edit' }, true), 'Catalog · Lavino');
  assert.equal(formatDocumentTitle({}, { name: 'Kitchen' }, true), 'Kitchen · Lavino');
  assert.equal(formatDocumentTitle({}, { name: 'Kitchen' }, false), 'Chiller · Lavino');
  assert.equal(formatDocumentTitle({}, { name: 'Account' }, false), 'Account · Lavino');
});
