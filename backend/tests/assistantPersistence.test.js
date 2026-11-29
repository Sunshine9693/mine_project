const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Note = require('../models/Note');
const Task = require('../models/Task');
const Reminder = require('../models/Reminder');
const Conversation = require('../models/Conversation');
const { chat } = require('../controllers/aiController');

test('assistant confirmations correspond to owned database writes, updates and history', async () => {
  const database = await MongoMemoryServer.create();
  await mongoose.connect(database.getUri());
  const userId = new mongoose.Types.ObjectId();
  let conversationId;
  const send = async (message, owner = userId) => {
    let status, body;
    await chat({ user: { id: owner }, body: { message, ...(owner === userId ? { conversationId } : {}) } }, {
      status(code) { status = code; return this; }, json(value) { body = value; return this; },
    });
    if (body.conversationId && owner === userId) conversationId = body.conversationId;
    return { status, body };
  };
  try {
    const created = await send('एक नया नोट सेव करो: QA हिंदी परीक्षण — कल UI की समीक्षा करनी है।');
    assert.equal(created.status, 200);
    assert.equal(created.body.action.type, 'CREATE_NOTE');
    assert.equal(await Note.countDocuments({ userId }), 1);
    assert.equal((await Note.findOne({ userId })).content, 'QA हिंदी परीक्षण — कल UI की समीक्षा करनी है।');
    const list = await send('मेरे नोट दिखाओ');
    assert.equal(list.body.action.data.notes.length, 1);
    const createEnglish = await send('Create a note: QA weather ideas');
    assert.equal(createEnglish.body.intent, 'CREATE_NOTE');
    await send('Update my QA weather ideas note to bring an umbrella');
    assert.equal((await Note.findOne({ userId, title: 'QA weather ideas' })).content, 'bring an umbrella');
    const task = await send('Create a task: QA regression, high priority');
    assert.equal(task.body.action.data.task.title, 'QA regression');
    await send('Update my QA regression task to low priority');
    assert.equal((await Task.findOne({ userId })).priority, 'LOW');
    await send('Mark my QA regression task as completed');
    assert.equal((await Task.findOne({ userId })).completed, true);
    await send('Remind me to review notes');
    assert.equal(await Reminder.countDocuments({ userId }), 0);
    const reminder = await send('Remind me tomorrow at 10 AM to review notes');
    assert.equal(reminder.body.action.data.reminder.time, '10:00');
    const invalid = await send('Remind me 2026-02-30 at 10 AM to review notes');
    assert.equal(invalid.status, 400);
    assert.equal(await Reminder.countDocuments({ userId }), 1);
    const other = await send('Delete my QA weather ideas note', new mongoose.Types.ObjectId());
    assert.equal(other.body.action, null);
    assert.equal(await Note.countDocuments({ userId }), 2);
    await send('Create a note: Duplicate title');
    await send('Create a note: Duplicate title');
    assert.equal((await send('Delete my Duplicate title note')).status, 400);
    await send('Delete my QA weather ideas note');
    assert.equal(await Note.countDocuments({ userId, title: 'QA weather ideas' }), 0);
    const unsupported = await send('मेरे लिए ईमेल भेज दो');
    assert.equal(unsupported.body.type, 'CLARIFICATION');
    assert.equal(unsupported.body.action, null);
    const saved = await Conversation.findById(conversationId);
    assert.ok(saved.messages.some((entry) => entry.content.includes('QA हिंदी परीक्षण')));
    assert.equal(saved.messages.at(-1).content, unsupported.body.response);
  } finally {
    await mongoose.disconnect();
    await database.stop();
  }
});
