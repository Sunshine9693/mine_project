import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getReplyVoice } from './useTextToSpeech.js';

test('Hindi replies use a Hindi voice even when the preferred device voice is English', () => {
  const english = { name: 'Voice 1', lang: 'en-US', default: true };
  const hindi = { name: 'Voice 2', lang: 'hi-IN' };
  assert.equal(getReplyVoice('सुप्रभात!', [english, hindi], english).voice, hindi);
  assert.deepEqual(getReplyVoice('सुप्रभात!', [english], english), { lang: 'hi-IN', voice: null });
  assert.equal(getReplyVoice('Good morning!', [english, hindi], hindi).voice, english);
});
