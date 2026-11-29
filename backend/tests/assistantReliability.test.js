const { test } = require('node:test');
const assert = require('node:assert/strict');
const { detectIntent, parseNoteInput, parseTaskInput, parseReminderInput } = require('../services/intentService');
const { selectConversationContext } = require('../services/conversationContext');
const { isUnsupportedActionRequest } = require('../services/commandLanguage');

test('Hindi and Hinglish writes reach real productivity actions and preserve content', () => {
  const message = 'एक नया नोट सेव करो: QA हिंदी परीक्षण — कल UI की समीक्षा करनी है।';
  assert.equal(detectIntent(message), 'CREATE_NOTE');
  assert.equal(parseNoteInput(message).content, 'QA हिंदी परीक्षण — कल UI की समीक्षा करनी है।');
  assert.equal(detectIntent('note banao: weather review'), 'CREATE_NOTE');
  assert.equal(detectIntent('मेरे नोट दिखाओ'), 'SEARCH_NOTES');
  assert.equal(isUnsupportedActionRequest('मेरे लिए ईमेल भेज दो'), true);
});
test('task parsing removes command punctuation and priority instructions', () => {
  assert.deepEqual([parseTaskInput('Create a task: QA assistant smoke test, high priority').title, parseTaskInput('Create a task: QA assistant smoke test, high priority').priority], ['QA assistant smoke test', 'HIGH']);
});
test('reminders use 24 hour values and ask for missing schedule instead of inventing one', () => {
  assert.equal(parseReminderInput('Remind me tomorrow at 10 AM to review notes').time, '10:00');
  assert.equal(parseReminderInput('Remind me tomorrow at 12 AM to review notes').time, '00:00');
  assert.equal(parseReminderInput('Remind me tomorrow at 19:30 to review notes').time, '19:30');
  assert.equal(parseReminderInput('Remind me to review notes').time, null);
  assert.equal(parseReminderInput('Remind me to review notes').date, null);
  assert.equal(parseReminderInput('मुझे कल सुबह 10 बजे याद दिलाना: समीक्षा').time, '10:00');
});
test('conversation context retains opening facts and relevant older messages beyond twelve turns', () => {
  const history = [{ role: 'user', content: 'My codename is Mango-47' }, ...Array.from({ length: 70 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `Unrelated discussion ${i}` }))];
  history[30] = { role: 'user', content: 'My library password hint is blue flowers' };
  const context = selectConversationContext(history, 'What is my library password hint?');
  assert.ok(context.some((m) => m.content.includes('Mango-47')));
  assert.ok(context.some((m) => m.content.includes('blue flowers')));
  assert.equal(context.at(-1).content, history.at(-1).content);
  assert.ok(context.length <= 40);
});
