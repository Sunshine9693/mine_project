const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const { readProviderStream } = require('../services/providerStream');
const { normalizeVoiceTranscript } = require('../services/voiceTranscript');

test('provider SSE preserves split Hindi UTF-8 and forwards text before completion', async () => {
  let yielded = false; const deltas = [];
  const bytes = Buffer.from(': keepalive\n\ndata: {"choices":[{"delta":{"content":"नई दिल्ली।"}}]}\n\n');
  const stream = Readable.from((async function* () { for (const byte of bytes) yield Buffer.from([byte]); yielded = true; assert.equal(deltas.join(''), 'नई दिल्ली।'); yield 'data: [DONE]\n\n'; })());
  assert.equal(await readProviderStream(stream, (text) => deltas.push(text)), 'नई दिल्ली।');
  assert.ok(yielded);
});
test('truncated and provider-error streams never appear complete', async () => {
  await assert.rejects(readProviderStream(Readable.from(['data: {"choices":[{"delta":{"content":"partial"}}]}\n\n']), () => {}), /before completing/);
  await assert.rejects(readProviderStream(Readable.from(['data: {"error":{"message":"failed"}}\n\n']), () => {}), /interrupted/);
});
test('Hindi trailing wake-word confusion is repaired without deleting actual conjunctions', () => {
  assert.equal(normalizeVoiceTranscript('भारत की राजधानी क्या है और', 'hi'), 'भारत की राजधानी क्या है');
  assert.equal(normalizeVoiceTranscript('भारत की राजधानी क्या है ऑरा?', 'hi'), 'भारत की राजधानी क्या है');
  for (const value of ['दिल्ली और मुंबई का मौसम बताओ', 'भारत की राजधानी क्या है और वहाँ कितने लोग हैं', 'सेब और संतरे', 'और']) assert.equal(normalizeVoiceTranscript(value, 'hi'), value);
  assert.equal(normalizeVoiceTranscript('What is AURA?', 'en'), 'What is AURA?');
});
