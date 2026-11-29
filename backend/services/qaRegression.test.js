const test = require('node:test');
const assert = require('node:assert/strict');
const { validateReminderSchedule } = require('./reminderValidation');
const { searchRecords } = require('./searchRecordsService');
const { calculate } = require('../controllers/informationController');

test('enabled reminders require a calendar-valid date and 24-hour time', () => {
  for (const input of [{}, { date: '2026-11-30' }, { date: '2026-02-30', time: '09:00' }, { date: '2026-12-01', time: '25:00' }]) assert.throws(() => validateReminderSchedule(input), { status: 400 });
  assert.doesNotThrow(() => validateReminderSchedule({ date: '2028-02-29', time: '09:00' }));
  assert.doesNotThrow(() => validateReminderSchedule({ enabled: false }));
});

test('record search escapes regex metacharacters and scopes every collection to the user', async () => {
  const models = {};
  for (const name of ['Note', 'Task', 'Reminder', 'Conversation']) models[name] = { find(query) {
    assert.equal(query.userId, 'owner');
    const pattern = Object.values(query.$or[0])[0];
    assert.equal(pattern.test('.*'), true); assert.equal(pattern.test('anything'), false);
    return { sort() { return this; }, limit(value) { assert.equal(value, 20); return this; }, lean: async () => [{ _id: name, title: 'Literal .*', updatedAt: '2026-11-29', messages: [] }] };
  } };
  const results = await searchRecords('owner', '.*', models);
  assert.equal(results.length, 4); assert.equal(results.find((item) => item.type === 'conversation').path, '/assistant?conversation=Conversation');
});

test('empty and oversized searches do not query the database', async () => {
  await assert.rejects(searchRecords('owner', ''), { status: 400 });
  await assert.rejects(searchRecords('owner', 'x'.repeat(201)), { status: 400 });
});

test('calculator API returns a specific client error for division by zero', () => {
  let result;
  calculate({ body: { expression: '1 / 0' } }, {}, (error) => { result = error; });
  assert.equal(result.status, 400); assert.match(result.message, /divide by zero/);
});
