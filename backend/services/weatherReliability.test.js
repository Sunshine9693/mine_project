const test = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios');
const { getWeather } = require('./weatherService');
const providerResponse = { data: { name: 'QA City', coord: { lat: 17, lon: 78 }, main: { temp: 25, feels_like: 26, humidity: 60 }, weather: [{ description: 'clear' }], wind: { speed: 2 }, sys: { country: 'IN' } } };
const setup = (t) => {
  const previousGet = axios.get; const previousKey = process.env.WEATHER_API_KEY;
  t.after(() => { axios.get = previousGet; if (previousKey === undefined) delete process.env.WEATHER_API_KEY; else process.env.WEATHER_API_KEY = previousKey; });
};
test('uses the configured weather API key and caches normalized current conditions', async (t) => {
  setup(t); process.env.WEATHER_API_KEY = 'test-only-key'; let calls = 0;
  axios.get = async (url, options) => { calls++; assert.match(url, /openweathermap/); assert.equal(options.params.appid, 'test-only-key'); return providerResponse; };
  const result = await getWeather('QA Weather City 1');
  assert.equal(result.temperature, 25); assert.equal(result.provider, 'OpenWeather'); assert.equal(result.windSpeed, 7);
  assert.ok(result.fetchedAt); await getWeather('QA Weather City 1'); assert.equal(calls, 1);
});
test('coalesces simultaneous weather requests for the same city', async (t) => {
  setup(t); process.env.WEATHER_API_KEY = 'test-only-key'; let calls = 0; let resolve;
  axios.get = () => { calls++; return new Promise((done) => { resolve = done; }); };
  const first = getWeather('QA Weather City 2'); const second = getWeather('QA Weather City 2');
  resolve(providerResponse); assert.deepEqual(await first, await second); assert.equal(calls, 1);
});
test('weather rate limits have a cooldown instead of repeated upstream calls', async (t) => {
  setup(t); delete process.env.WEATHER_API_KEY; let calls = 0;
  axios.get = async () => { calls++; throw { response: { status: 429 }, message: 'Rate limited' }; };
  await assert.rejects(getWeather('QA Weather City 3'), { status: 429 });
  await assert.rejects(getWeather('QA Weather City 3'), { status: 429 }); assert.equal(calls, 1);
});
