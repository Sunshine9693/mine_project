import test from 'node:test';
import assert from 'node:assert/strict';
import { getBrowserWeather } from './weatherClient.js';

test('public weather fallback omits credentials and returns real normalized conditions', async () => {
  let count = 0;
  const request = async (url, options) => {
    assert.equal(options.credentials, 'omit'); assert.equal(options.headers, undefined); count++;
    const data = url.includes('geocoding-api') ? { results: [{ name: 'Hyderabad', latitude: 17.4, longitude: 78.5, country: 'India' }] } : { current: { temperature_2m: 27.2, weather_code: 0 }, daily: { time: ['2026-11-29'], temperature_2m_max: [29] } };
    return { ok: true, json: async () => data };
  };
  const value = await getBrowserWeather('QA weather normal', request);
  assert.equal(value.temperature, 27); assert.equal(value.city, 'Hyderabad'); assert.equal(value.forecast.length, 1);
  await getBrowserWeather('QA weather normal', request); assert.equal(count, 2);
});
test('unknown cities do not request a forecast', async () => {
  let count = 0;
  await assert.rejects(getBrowserWeather('QA unknown city', async () => { count++; return { ok: true, json: async () => ({}) }; }), /City not found/);
  assert.equal(count, 1);
});
test('provider rate limits remain honest errors, without invented weather', async () => {
  await assert.rejects(getBrowserWeather('QA busy city', async () => ({ ok: false, status: 429 })), /Weather is busy/);
});
