import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequestOrder } from './requestOrder.js';

test('a delayed snapshot cannot replace a newer response', async () => {
  const order = createRequestOrder();
  const first = order.begin(), second = order.begin();
  let displayed;
  await Promise.resolve().then(() => { if (second.current()) displayed = 'new'; second.finish(); });
  await Promise.resolve().then(() => { if (first.current()) displayed = 'old'; first.finish(); });
  assert.equal(displayed, 'new');
});
test('a live update invalidates a pending snapshot and requests a replacement', () => {
  const order = createRequestOrder(), snapshot = order.begin();
  assert.equal(order.invalidate(), true);
  assert.equal(snapshot.current(), false);
  const fresh = order.begin();
  snapshot.finish();
  assert.equal(fresh.current(), true);
  assert.equal(order.invalidate(), true);
});
test('a completed request needs no replacement until another request starts', () => {
  const order = createRequestOrder(), snapshot = order.begin();
  snapshot.finish();
  assert.equal(order.invalidate(), false);
  assert.equal(snapshot.current(), false);
});
