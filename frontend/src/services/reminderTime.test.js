import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeReminderTime } from './reminderTime.js';
test('legacy reminder times remain editable without changing the scheduled hour', () => {
  assert.equal(normalizeReminderTime('10:00 AM'), '10:00');
  assert.equal(normalizeReminderTime('12:05 AM'), '00:05');
  assert.equal(normalizeReminderTime('02:30 PM'), '14:30');
  assert.equal(normalizeReminderTime('23:45'), '23:45');
  assert.equal(normalizeReminderTime('25:00'), '');
});
