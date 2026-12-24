const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const axios = require('axios');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Note = require('../models/Note');
const Task = require('../models/Task');
const Reminder = require('../models/Reminder');
const Conversation = require('../models/Conversation');
const { chat } = require('../controllers/aiController');

test('assistant confirmations correspond to owned database writes, updates and history', async (t) => {
  const database = await MongoMemoryServer.create();
  await mongoose.connect(database.getUri());
  const userId = new mongoose.Types.ObjectId();
  let conversationId;
  const send = async (message, owner = userId, options = {}) => {
    let status, body;
    await chat({ user: { id: owner }, body: { message, ...options, ...(owner === userId ? { conversationId } : {}) } }, {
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

    const previousKey = process.env.OPENROUTER_API_KEY;
    const previousModel = process.env.OPENROUTER_MODEL;
    process.env.OPENROUTER_API_KEY = 'test-key';
    process.env.OPENROUTER_MODEL = 'test-model';
    t.after(() => {
      if (previousKey === undefined) delete process.env.OPENROUTER_API_KEY;
      else process.env.OPENROUTER_API_KEY = previousKey;
      if (previousModel === undefined) delete process.env.OPENROUTER_MODEL;
      else process.env.OPENROUTER_MODEL = previousModel;
    });
    const provider = t.mock.method(axios, 'post', async () => ({
      data: { choices: [{ message: { content: 'भारत की राजधानी नई दिल्ली है।' } }] },
    }));
    provider.mock.mockImplementationOnce(async () => ({
      data: { choices: [{ message: { content: JSON.stringify({
        transcript: 'भारत की राजधानी क्या है?',
        reply: 'भारत की राजधानी नई दिल्ली है।',
      }) } }] },
    }));
    const spoken = await send('بھارت کی راجدھانی کیا ہے؟', userId, { inputType: 'VOICE', voiceLanguage: 'hi' });
    assert.equal(spoken.body.transcript, 'भारत की राजधानी क्या है?');
    assert.equal(spoken.body.intent, 'CHAT');
    assert.equal(provider.mock.callCount(), 1);
    assert.match(provider.mock.calls[0].arguments[1].messages[0].content, /Hindi written in Devanagari/);
    assert.equal(spoken.body.response, 'भारत की राजधानी नई दिल्ली है।');

    // Live providers can ignore the JSON format and answer in Urdu script.
    // Correct both strings without running commands from the corrected transcript.
    const callsBeforeRepair = provider.mock.callCount();
    provider.mock.mockImplementation(async (_url, request) => {
      const translating = request.messages[0].content.includes('professional translator');
      const question = translating && JSON.parse(request.messages.at(-1).content).text === 'بھارت کی راجدھانی کیا ہے؟';
      return { data: { choices: [{ message: { content: translating
        ? (question ? 'भारत की राजधानी क्या है?' : 'भारत की राजधानी नई दिल्ली है।')
        : 'بھارت کی راجدھانی نئی دہلی ہے۔' } }] } };
    });
    const repaired = await send('بھارت کی راجدھانی کیا ہے؟', userId, { inputType: 'VOICE', voiceLanguage: 'hi' });
    assert.equal(repaired.status, 200);
    assert.equal(repaired.body.transcript, 'भारत की राजधानी क्या है?');
    assert.equal(repaired.body.response, 'भारत की राजधानी नई दिल्ली है।');
    assert.equal(provider.mock.callCount() - callsBeforeRepair, 3);
    const repairedHistory = await Conversation.findById(conversationId);
    assert.equal(repairedHistory.messages.at(-2).content, repaired.body.transcript);
    assert.equal(repairedHistory.messages.at(-1).content, repaired.body.response);

    provider.mock.mockImplementation(async () => ({
      data: { choices: [{ message: { content: 'بھارت کی راجدھانی نئی دہلی ہے۔' } }] },
    }));
    const failedRepair = await send('Namaste', userId, { inputType: 'VOICE', voiceLanguage: 'hi' });
    assert.equal(failedRepair.status, 502);
    assert.equal((await Conversation.findById(conversationId)).messages.length, repairedHistory.messages.length);

    // Formatting a transcript must never create a database write.
    provider.mock.mockImplementationOnce(async () => ({
      data: { choices: [{ message: { content: JSON.stringify({
        transcript: 'एक नया नोट सेव करो: उदाहरण',
        reply: 'कृपया अपना सवाल स्पष्ट करें।',
      }) } }] },
    }));
    const notesBefore = await Note.countDocuments({ userId });
    const rewritten = await send('Namaste', userId, { inputType: 'VOICE', voiceLanguage: 'hi' });
    assert.equal(rewritten.body.intent, 'CHAT');
    assert.equal(rewritten.body.action, null);
    assert.equal(await Note.countDocuments({ userId }), notesBefore);
    provider.mock.mockImplementationOnce(async () => ({
      data: { choices: [{ message: { content: 'The capital of India is New Delhi.' } }] },
    }));
    const englishTurn = await send('What is the capital of India?', userId, { inputType: 'VOICE', voiceLanguage: 'en' });
    assert.equal(englishTurn.status, 200);
    assert.equal(englishTurn.body.response, 'The capital of India is New Delhi.');
    assert.match(provider.mock.calls.at(-1).arguments[1].messages[0].content, /voice conversation is in English/);
  } finally {
    await mongoose.disconnect();
    await database.stop();
  }
});
