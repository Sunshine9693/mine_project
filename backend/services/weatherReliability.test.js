const test = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios');
let { getWeather } = require('./weatherService');
const providerResponse = { data: { name: 'QA City', coord: { lat: 17, lon: 78 }, main: { temp: 25, feels_like: 26, humidity: 60 }, weather: [{ description: 'clear' }], wind: { speed: 2 }, sys: { country: 'IN' } } };
const setup = (t) => {
  delete require.cache[require.resolve('./weatherFallbackService')];
  delete require.cache[require.resolve('./weatherService')];
  ({ getWeather } = require('./weatherService'));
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
  await assert.rejects(getWeather('QA Weather City 3'), { status: 429 }); assert.equal(calls, 2);
  await assert.rejects(getWeather('QA Weather City 4'), { status: 429 }); assert.equal(calls, 2);
});

const backup = (latitude = 17, longitude = 78) => ({ data: {
  current_condition: [{ temp_C: '25', FeelsLikeC: '26', humidity: '60', windspeedKmph: '8', precipMM: '0.2', weatherDesc: [{ value: 'Clear' }] }],
  nearest_area: [{ latitude: String(latitude), longitude: String(longitude), areaName: [{ value: 'QA City' }], country: [{ value: 'India' }] }],
  request: [{ query: `Lat ${latitude} and Lon ${longitude}`, type: 'LatLon' }],
} });

test('rate-limited public weather fails over, caches results and skips that provider across cities', async (t) => {
  setup(t); delete process.env.WEATHER_API_KEY;
  let primary = 0, lookups = 0, weather = 0;
  axios.get = async (url, options) => {
    if (url.includes('open-meteo')) { primary++; throw { response: { status: 429, headers: { 'retry-after': '600' } }, message: 'Rate limited' }; }
    if (url.includes('photon')) {
      lookups++;
      const latitude = options.params.q === 'Hyderabad' ? 17 : 22;
      return { data: { features: [{ geometry: { coordinates: [78, latitude] }, properties: { name: options.params.q, country: 'India' } }] } };
    }
    assert.match(url, /^https:\/\/wttr\.in\//);
    assert.equal(options.params.format, 'j1');
    weather++;
    return backup(url.includes('17.000') ? 17 : 22, 78);
  };
  const first = await getWeather('Hyderabad');
  assert.equal(first.provider, 'wttr.in'); assert.equal(first.temperature, 25); assert.equal(first.windSpeed, 8);
  assert.deepEqual(await getWeather('HYDERABAD'), first);
  const second = await getWeather('Kolkata');
  assert.equal(second.city, 'Kolkata'); assert.equal(second.latitude, 22);
  assert.equal(primary, 2); assert.equal(lookups, 2); assert.equal(weather, 2);
});

test('backup reuses resolved coordinates when only the primary forecast is rate limited', async (t) => {
  setup(t); delete process.env.WEATHER_API_KEY; let calls = 0;
  axios.get = async (url) => {
    calls++;
    if (url.includes('geocoding-api')) return { data: { results: [{ name: 'Kolkata', country: 'India', latitude: 22, longitude: 88 }] } };
    if (url.includes('api.open-meteo')) throw { response: { status: 429 }, message: 'Rate limited' };
    assert.match(url, /^https:\/\/wttr\.in\//);
    return backup(22, 88);
  };
  assert.equal((await getWeather('Kolkata')).provider, 'wttr.in');
  assert.equal(calls, 3);
});

test('a forecast cooldown keeps geocoding available for a different city', async (t) => {
  setup(t); delete process.env.WEATHER_API_KEY;
  let forecasts = 0, geocodes = 0;
  axios.get = async (url, options) => {
    if (url.includes('geocoding-api')) {
      geocodes++;
      return { data: { results: [{ name: options.params.name, country: 'India', latitude: options.params.name === 'Hyderabad' ? 17 : 22, longitude: 78 }] } };
    }
    if (url.includes('api.open-meteo')) { forecasts++; throw { response: { status: 429 }, message: 'Rate limited' }; }
    assert.match(url, /^https:\/\/wttr\.in\//);
    return backup(url.includes('17.000') ? 17 : 22, 78);
  };
  assert.equal((await getWeather('Hyderabad')).city, 'Hyderabad');
  assert.equal((await getWeather('Kolkata')).city, 'Kolkata');
  assert.equal(forecasts, 1);
  assert.equal(geocodes, 2);
});

test('unknown locations never use wttr city/IP default weather', async (t) => {
  setup(t); delete process.env.WEATHER_API_KEY;
  axios.get = async (url) => {
    if (url.includes('geocoding-api')) return { data: { results: [] } };
    assert.match(url, /photon/);
    return { data: { features: [] } };
  };
  await assert.rejects(getWeather('QA Unknown City'), { status: 404, code: 'WEATHER_CITY_NOT_FOUND' });
});

test('mismatched fallback weather coordinates are rejected instead of returning another city', async (t) => {
  setup(t); delete process.env.WEATHER_API_KEY;
  axios.get = async (url) => {
    if (url.includes('open-meteo')) throw { response: { status: 429 }, message: 'Rate limited' };
    if (url.includes('photon')) return { data: { features: [{ geometry: { coordinates: [78, 17] }, properties: { name: 'Hyderabad', country: 'India' } }] } };
    return backup(25, 51);
  };
  await assert.rejects(getWeather('Hyderabad'), { status: 502, code: 'WEATHER_UNAVAILABLE' });
});
