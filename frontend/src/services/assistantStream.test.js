import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readAssistantStream, createSpeechChunks } from './assistantStream.js';
const sse = (parts) => new Response(new ReadableStream({ start(controller) { for (const part of parts) controller.enqueue(new TextEncoder().encode(part)); controller.close(); } }), { headers: { 'Content-Type': 'text/event-stream' } });
test('assistant deltas arrive before the final saved payload, even across network boundaries', async () => {
  const seen = [];
  const result = await readAssistantStream(sse(['event: del','ta\ndata: {"text":"नई दिल्ली।"}\n\nevent: done\ndata: {"success":true,"response":"नई दिल्ली।","conversationId":"owned"}\n\n']), (text) => seen.push(text));
  assert.deepEqual(seen, ['नई दिल्ली।']); assert.equal(result.conversationId, 'owned');
});
test('stream errors and disconnects never look like a saved reply', async () => {
  await assert.rejects(readAssistantStream(sse(['event: delta\ndata: {"text":"partial"}\n\n'])), /before the reply was saved/);
  await assert.rejects(readAssistantStream(sse(['event: error\ndata: {"message":"busy"}\n\n'])), /busy/);
  await assert.rejects(readAssistantStream(new Response('{"message":"Not authorized"}', {status:401})), e => e.response.status === 401);
});
test('speech chunks preserve decimals, final fragments, and multiple Hindi/English sentences', () => {
  const said = [], chunks = createSpeechChunks(text => said.push(text));
  chunks.push('The value is 3.'); chunks.push('14. Next'); chunks.push(' sentence! भारत की राजधानी नई दिल्ली है। Remaining'); chunks.finish();
  assert.deepEqual(said, ['The value is 3.14.', 'Next sentence!', 'भारत की राजधानी नई दिल्ली है।', 'Remaining']);
});
