import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickSpeechLanguage, replyVoiceLanguage } from './voiceLanguage.js';

const ids = { '<|en|>': 0, '<|hi|>': 1, '<|ur|>': 2 };

test('auto recognition uses the spoken language instead of the default English token', () => {
  assert.equal(pickSpeechLanguage([1, 6, 2], ids), 'hi');
  assert.equal(pickSpeechLanguage([7, 3, 2], ids), 'en');
  assert.equal(pickSpeechLanguage([1, 5, 5.4], ids), 'hi');
  assert.equal(pickSpeechLanguage([1, 4, 7], ids), 'ur');
});

test('spoken replies use a Hindi voice for Hindi text', () => {
  assert.equal(replyVoiceLanguage('भारत की राजधानी नई दिल्ली है।'), 'hi');
  assert.equal(replyVoiceLanguage('The capital is New Delhi.'), 'en');
});
