import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseUtilityNumber } from './utilityNumber.js';

test('empty and malformed utility values are rejected while zero and signed decimals remain valid', () => {
  for (const value of ['', '   ', null, undefined, false, [], {}, 'not a number', 'Infinity', Infinity]) {
    assert.equal(parseUtilityNumber(value), null);
  }
  assert.equal(parseUtilityNumber('0'), 0);
  assert.equal(parseUtilityNumber(0), 0);
  assert.equal(parseUtilityNumber('-40'), -40);
  assert.equal(parseUtilityNumber(' 2.5 '), 2.5);
});
