import { test } from 'node:test';
import assert from 'node:assert/strict';
import { releaseVoiceEngines, warmTranscription } from './localVoice.js';

test('successive voice turns reuse a worker instead of rebuilding the model session', async (t) => {
  let created = 0;
  let terminated = 0;
  class Worker {
    constructor() { created++; }
    postMessage({ id }) { queueMicrotask(() => this.onmessage({ data: { id, result: true } })); }
    terminate() { terminated++; }
  }
  globalThis.Worker = Worker;
  t.after(() => { releaseVoiceEngines(); delete globalThis.Worker; });
  const signal = new AbortController().signal;
  await warmTranscription(signal);
  await warmTranscription(signal);
  assert.equal(created, 1);
  assert.equal(terminated, 0);
  releaseVoiceEngines();
  assert.equal(terminated, 1);
});

test('canceling pending voice processing releases the worker and permits a new turn', async (t) => {
  let created = 0;
  let respond = false;
  class Worker {
    constructor() { created++; }
    postMessage({ id }) {
      if (respond) queueMicrotask(() => this.onmessage({ data: { id, result: true } }));
    }
    terminate() {}
  }
  globalThis.Worker = Worker;
  t.after(() => { releaseVoiceEngines(); delete globalThis.Worker; });
  const controller = new AbortController();
  const pending = warmTranscription(controller.signal);
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  respond = true;
  await warmTranscription(new AbortController().signal);
  assert.equal(created, 2);
  releaseVoiceEngines();
});
