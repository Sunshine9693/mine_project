import { test } from 'node:test';
import assert from 'node:assert/strict';
import { englishLocale, startEnglishRecognition } from './englishRecognition.js';
import { getReplyVoice } from './replyVoice.js';

const event = (text, isFinal) => {
  const item = [{ transcript: text }]; item.isFinal = isFinal;
  return { results: [item] };
};
const setup = (t) => {
  let instance;
  globalThis.SpeechRecognition = class {
    constructor() { instance = this; }
    start() {}
    stop() {}
    abort() { this.aborted = true; }
  };
  t.after(() => { delete globalThis.SpeechRecognition; });
  return () => instance;
};

test('English final results immediately finish a turn; interim guesses never send commands', async (t) => {
  const current = setup(t);
  let sent = 0, partial;
  const engine = startEnglishRecognition({ locale: 'en-IN', onFinal: () => sent++, onUnavailable() {}, onInterim: (value) => { partial = value; } });
  assert.equal(current().lang, 'en-IN');
  current().onresult(event('Create a task', false));
  assert.equal(sent, 0);
  assert.equal(partial, 'Create a task');
  current().onresult(event('What is the capital of India?', true));
  assert.equal(await engine.finish(), 'What is the capital of India?');
  assert.equal(sent, 1);
  current().onresult(event('Duplicate', true));
  assert.equal(sent, 1);
  engine.cancel();
});

test('browser service failure falls back to the captured clip without sending a partial guess', async (t) => {
  const current = setup(t);
  let unavailable = 0;
  const engine = startEnglishRecognition({ onFinal() { assert.fail('must not send'); }, onUnavailable() { unavailable++; } });
  current().onresult(event('Delete my', false));
  current().onerror({ error: 'network' });
  assert.equal(await engine.finish(), '');
  assert.equal(unavailable, 1);
  engine.cancel();
});

test('cancel detaches stale speech events and stops the browser microphone service', async (t) => {
  const current = setup(t);
  const engine = startEnglishRecognition({ onFinal() { assert.fail('canceled'); }, onUnavailable() {} });
  engine.cancel();
  assert.equal(await engine.finish(), '');
  assert.equal(current().onresult, null);
  assert.equal(current().aborted, true);
});

test('silence flush waits for the final result returned by recognition.stop', async (t) => {
  const current = setup(t);
  const engine = startEnglishRecognition({ onFinal() {}, onUnavailable() {} });
  current().stop = () => current().onresult(event('Set a reminder for tomorrow', true));
  assert.equal(await engine.finish(), 'Set a reminder for tomorrow');
  engine.cancel();
});

test('Hindi requires explicit selection and Urdu auto detection stays disabled', () => {
  assert.equal(englishLocale('ur-PK'), 'en-IN');
  assert.equal(englishLocale('auto'), 'en-IN');
  assert.equal(englishLocale('en-US'), 'en-US');
  assert.equal(englishLocale('en-GB'), 'en-GB');
  assert.equal(englishLocale('hi-IN'), 'hi-IN');
});

test('an unresponsive browser service cannot leave Understanding stuck', async (t) => {
  setup(t);
  const engine = startEnglishRecognition({ onFinal() { assert.fail('no final result'); }, onUnavailable() {} });
  assert.equal(await engine.finish(), '');
  engine.cancel();
});

test('female English voice replaces a saved male voice and prefers local playback', () => {
  const david = { name: 'Microsoft David', lang: 'en-US', localService: true, default: true };
  const cloud = { name: 'Google US English', lang: 'en-US', localService: false };
  const zira = { name: 'Microsoft Zira', lang: 'en-US', localService: true };
  assert.equal(getReplyVoice('', [david, cloud, zira], david).voice, zira);
  assert.equal(getReplyVoice('', [david]).voice, null);
  assert.equal(getReplyVoice('', [cloud, zira], cloud).voice, cloud);
});

test('Hindi replies use an installed female Hindi voice without switching to an English voice', () => {
  const zira = { name: 'Microsoft Zira', lang: 'en-US', localService: true };
  const swara = { name: 'Microsoft Swara', lang: 'hi-IN', localService: false };
  assert.equal(getReplyVoice('नमस्ते', [zira, swara], zira).voice, swara);
  assert.equal(getReplyVoice('नमस्ते', [zira], zira).voice, null);
});
