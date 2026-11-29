import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sendAssistantRequest } from './assistantClient.js';
test('assistant weather quota fallback returns actual conditions and saves both turns to the same conversation', async () => {
  const calls = [];
  const client = { async post(path, body) {
    calls.push({ path, body });
    if (path === '/ai/chat') throw { response: { data: { conversationId: 'chat123', weatherFallback: { city: 'Delhi' } } } };
    return { data: {} };
  } };
  const result = await sendAssistantRequest(client, { message: 'Weather in Delhi' }, { weatherRequest: async (city) => ({ city, temperature: 24, feelsLike: 25, condition: 'Clear sky' }) });
  assert.equal(result.action.type, 'WEATHER');
  assert.equal(result.conversationId, 'chat123');
  assert.equal(calls[1].body.role, 'user');
  assert.equal(calls[2].body.content, result.response);
  assert.equal(calls[2].path, '/conversations/chat123/messages');
});
test('authentication errors never trigger public weather fallback', async () => {
  let weatherCalled = false;
  const authError = { response: { status: 401, data: { message: 'Not authorized' } } };
  await assert.rejects(sendAssistantRequest({ post: async () => { throw authError; } }, { message: 'Weather in Delhi' }, { weatherRequest: async () => { weatherCalled = true; } }), (error) => error === authError);
  assert.equal(weatherCalled, false);
});
test('a failed public provider is an error and cannot write invented weather to history', async () => {
  let calls = 0;
  const client = { post: async () => { calls++; throw { response: { data: { conversationId: 'chat123', weatherFallback: { city: 'Delhi' } } } }; } };
  await assert.rejects(sendAssistantRequest(client, { message: 'Weather in Delhi' }, { weatherRequest: async () => { throw new Error('Weather unavailable'); } }), /Weather unavailable/);
  assert.equal(calls, 1);
});
