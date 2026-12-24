const axios = require('axios');

const USER_AGENT = 'AURA-weather/1.0 (https://github.com/Sunshine9693/mine_project)';
const places = new Map();
const pendingPlaces = new Map();
const geocodeFailures = new Map();
let geocodeQueue = Promise.resolve();
let nextGeocodeAt = 0;
const failure = (message, status = 502) => Object.assign(new Error(message), {
  status, code: status === 404 ? 'WEATHER_CITY_NOT_FOUND' : status === 429 ? 'WEATHER_RATE_LIMITED' : 'WEATHER_UNAVAILABLE',
});
const coordinate = (value) => Number.isFinite(value) ? value : null;
const numeric = (value) => value !== null && value !== undefined && String(value).trim() !== '' && Number.isFinite(Number(value)) ? Number(value) : null;
const cityKey = (value) => String(value).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const locate = async (query) => {
  if (typeof query === 'object' && query) {
    const latitude = coordinate(query.latitude), longitude = coordinate(query.longitude);
    if (latitude === null || longitude === null || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) throw failure('Please provide valid coordinates.', 400);
    return { ...query, latitude, longitude };
  }
  const name = String(query).trim();
  const key = cityKey(name);
  if (places.get(key)?.until > Date.now()) return places.get(key).place;
  if (pendingPlaces.has(key)) return pendingPlaces.get(key);
  if (pendingPlaces.size >= 5) throw failure('Weather location lookup is busy. Please try again shortly.', 503);
  // Photon is only a low-volume fallback. Cache locations for a week and
  // serialize lookups at no more than one request per second.
  const task = geocodeQueue.then(async () => {
    const wait = Math.max(0, nextGeocodeAt - Date.now());
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    nextGeocodeAt = Date.now() + 1000;
    let place, lastError;
    const providers = [
      ['Open-Meteo', async () => {
        const { data } = await axios.get('https://geocoding-api.open-meteo.com/v1/search', {
          params: { name, count: 1, language: 'en', format: 'json' },
          headers: { 'User-Agent': USER_AGENT }, timeout: 5000,
        });
        const item = data?.results?.[0];
        if (!item) throw failure('City not found. Try adding the country name.', 404);
        return { ...item, geocodingProvider: 'Open-Meteo' };
      }],
      ['Photon', async () => {
        const { data } = await axios.get('https://photon.komoot.io/api/', {
          params: { q: name, limit: 3, lang: 'en', osm_tag: 'place' },
          headers: { 'User-Agent': USER_AGENT }, timeout: 5000,
        });
        const aliases = { calcutta: 'kolkata', bangalore: 'bengaluru', bombay: 'mumbai' };
        const requested = cityKey(name.split(',')[0]);
        const match = data?.features?.find((item) => {
          const found = cityKey(item.properties?.name || '');
          return found && (requested === found || aliases[requested] === found || requested.startsWith(`${found} `));
        });
        const [longitude, latitude] = match?.geometry?.coordinates || [];
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) throw failure('City not found. Try adding the country name.', 404);
        return { name: match.properties.name, country: match.properties.country || '', latitude, longitude, geocodingProvider: 'Photon' };
      }],
    ];
    // Geocoding and forecasts use independent endpoints and independent quotas.
    for (const [provider, lookup] of providers) {
      const cooldown = geocodeFailures.get(provider);
      if (cooldown?.until > Date.now()) { lastError = cooldown.error; continue; }
      try {
        place = await lookup();
        if (!Number.isFinite(place.latitude) || !Number.isFinite(place.longitude) || Math.abs(place.latitude) > 90 || Math.abs(place.longitude) > 180) throw failure('Location lookup returned invalid coordinates.');
        geocodeFailures.delete(provider); break;
      } catch (error) {
        place = null;
        if (error.status === 404) throw error;
        lastError = error;
        const retry = error.response?.headers?.['retry-after'];
        const seconds = Number(retry);
        const retryAt = retry && !Number.isFinite(seconds) ? Date.parse(retry) : Date.now() + (Number.isFinite(seconds) ? seconds * 1000 : 0);
        geocodeFailures.set(provider, { error, until: Math.max(Date.now() + (error.response?.status === 429 ? 300000 : 30000), retryAt || 0) });
      }
    }
    if (!place) throw lastError || failure('Location lookup is temporarily unavailable.');
    places.set(key, { place, until: Date.now() + 7 * 86400000 });
    if (places.size > 128) places.delete(places.keys().next().value);
    return place;
  });
  geocodeQueue = task.catch(() => {});
  pendingPlaces.set(key, task);
  try { return await task; } finally { pendingPlaces.delete(key); }
};

const getFallbackWeather = async (query) => {
  try {
    const place = await locate(query);
    // Query weather by validated coordinates: wttr's city lookup can silently
    // return IP-default weather for an unknown name.
    const point = `${place.latitude.toFixed(3)},${place.longitude.toFixed(3)}`;
    const { data } = await axios.get(`https://wttr.in/${encodeURIComponent(point)}`, {
      params: { format: 'j1', lang: 'en' }, headers: { 'User-Agent': USER_AGENT },
      timeout: 7000, maxContentLength: 512 * 1024,
    });
    const current = data?.current_condition?.[0];
    const area = data?.nearest_area?.[0];
    const latitude = numeric(area?.latitude), longitude = numeric(area?.longitude);
    const temperature = numeric(current?.temp_C), feelsLike = numeric(current?.FeelsLikeC);
    const humidity = numeric(current?.humidity), wind = numeric(current?.windspeedKmph);
    const precip = numeric(current?.precipMM);
    const target = String(data?.request?.[0]?.query || '').match(/Lat\s+(-?[\d.]+)\s+and\s+Lon\s+(-?[\d.]+)/i);
    const returnedLatitude = target ? Number(target[1]) : latitude;
    const returnedLongitude = target ? Number(target[2]) : longitude;
    if ([temperature, feelsLike, humidity, wind, precip, latitude, longitude, returnedLatitude, returnedLongitude].some((value) => value === null || !Number.isFinite(value))
      || Math.abs(returnedLatitude - place.latitude) > 0.2 || Math.abs(returnedLongitude - place.longitude) > 0.2
      || humidity < 0 || humidity > 100 || !current.weatherDesc?.[0]?.value) {
      throw failure('The backup weather provider returned invalid data. Please try again.');
    }
    return {
      city: place.name || area.areaName?.[0]?.value || 'Current location',
      country: place.country || area.country?.[0]?.value || '',
      location: place.name || area.areaName?.[0]?.value || 'Current location',
      latitude: place.latitude, longitude: place.longitude,
      temperature: Math.round(temperature), feelsLike: Math.round(feelsLike),
      condition: current.weatherDesc[0].value, humidity, wind, windSpeed: Math.round(wind),
      precipitation: precip, rain: null, snowfall: null, sunrise: null, sunset: null,
      sunriseLocal: data.weather?.[0]?.astronomy?.[0]?.sunrise || null,
      sunsetLocal: data.weather?.[0]?.astronomy?.[0]?.sunset || null,
      forecast: [], provider: 'wttr.in', geocodingProvider: place.geocodingProvider,
      fetchedAt: new Date().toISOString(), observationTime: current.observation_time || null,
    };
  } catch (error) {
    if (error.code?.startsWith('WEATHER_')) throw error;
    const status = error.response?.status;
    const normalized = failure(status === 429 ? 'Weather providers are temporarily busy. Please try again shortly.' : 'Weather is temporarily unavailable. Please try again.', status === 429 ? 429 : 502);
    normalized.retryAfter = error.response?.headers?.['retry-after'];
    throw normalized;
  }
};

module.exports = { getFallbackWeather, locateWeather: locate };
