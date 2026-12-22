const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const axios = require('axios');
const { transcribe, readAloud } = require('../controllers/voiceController');

test('voice API forwards audio bytes and returns provider results without hiding failures', async (t) => {
  const key = process.env.OPENROUTER_API_KEY;
  process.env.OPENROUTER_API_KEY = 'test-key';
  t.after(() => {
    if (key === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = key;
  });

  const wav = Buffer.alloc(48);
  wav.write('RIFF');
  wav.write('WAVE', 8);
  const provider = t.mock.method(axios, 'post', async (url) => (
    url.endsWith('/speech') ? { data: wav } : { data: { text: ' सुप्रभात ' } }
  ));
  const app = express();
  app.use(express.json());
  app.post('/transcribe', express.raw({ type: 'audio/*', limit: '2mb' }), transcribe);
  app.post('/speech', readAloud);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const record = (type, body, query = '') => fetch(`${base}/transcribe${query}`, {
    method: 'POST', headers: { 'Content-Type': type }, body,
  });

  const audio = Buffer.from([0x1a, 0x45, 0xdf, 0xa3]);
  const result = await record('audio/webm;codecs=opus', audio, '?language=hi');
  assert.deepEqual(await result.json(), { text: 'सुप्रभात' });
  assert.deepEqual(provider.mock.calls[0].arguments[1].input_audio, { format: 'webm', data: audio.toString('base64') });
  assert.equal(provider.mock.calls[0].arguments[1].language, 'hi');
  assert.equal((await record('audio/unknown', audio)).status, 415);
  assert.equal((await record('audio/webm', Buffer.alloc(0))).status, 400);
  assert.equal(provider.mock.callCount(), 1);

  const speech = await fetch(`${base}/speech`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'सुप्रभात' }),
  });
  assert.match(speech.headers.get('content-type'), /^audio\/wav/);
  assert.equal(speech.headers.get('cache-control'), 'no-store');
  assert.deepEqual(Buffer.from(await speech.arrayBuffer()), wav);

  provider.mock.mockImplementationOnce(async () => ({ data: { text: '   ' } }));
  assert.equal((await record('audio/webm', audio)).status, 422);
  provider.mock.mockImplementationOnce(async () => { throw { response: { status: 429 } }; });
  assert.equal((await record('audio/webm', audio)).status, 429);
});
