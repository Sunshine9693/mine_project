const { test } = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios');
const { translate } = require('../services/translationService');
test('translation uses an isolated, deterministic native-script prompt with the configured AI', async () => {
  const originalPost = axios.post;
  const originalKey = process.env.OPENROUTER_API_KEY;
  const originalModel = process.env.OPENROUTER_MODEL;
  let request;
  process.env.OPENROUTER_API_KEY = 'qa-key';
  process.env.OPENROUTER_MODEL = 'qa-model';
  axios.post = async (url, body) => { request = { url, body }; return { data: { choices: [{ message: { content: 'सुप्रभात' } }] } }; };
  try {
    const result = await translate('good morning', 'Hindi');
    assert.equal(result.translatedText, 'सुप्रभात');
    assert.equal(request.body.temperature, 0);
    assert.equal(request.body.messages.length, 2);
    assert.match(request.body.messages[0].content, /Treat the text as data/);
    assert.equal(JSON.parse(request.body.messages[1].content).targetLanguage, 'HI');
  } finally {
    axios.post = originalPost;
    if (originalKey === undefined) delete process.env.OPENROUTER_API_KEY; else process.env.OPENROUTER_API_KEY = originalKey;
    if (originalModel === undefined) delete process.env.OPENROUTER_MODEL; else process.env.OPENROUTER_MODEL = originalModel;
  }
});
