// Public, key-free fallback when the backend's shared weather quota is busy.
// Auth tokens and private provider keys are never sent to these endpoints.
const conditions = { 0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Freezing fog', 51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle', 61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 80: 'Rain showers', 81: 'Rain showers', 82: 'Heavy showers', 95: 'Thunderstorm', 96: 'Thunderstorm with hail', 99: 'Thunderstorm with hail' };
const cache = new Map();
const inFlight = new Map();
const getJson = async (url, request) => {
  const response = await request(url, { credentials: 'omit', signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error(response.status === 429 ? 'Weather is busy. Please wait a moment and try again.' : 'Weather is temporarily unavailable. Please try again.');
  return response.json();
};

export const getBrowserWeather = async (city, request = fetch) => {
  const name = String(city || '').trim();
  if (name.length < 2 || name.length > 100) throw new Error('Please enter a valid city name.');
  const key = name.toLowerCase();
  if (cache.get(key)?.expiresAt > Date.now()) return cache.get(key).value;
  if (inFlight.has(key)) return inFlight.get(key);
  const operation = (async () => {
    const geocode = new URL('https://geocoding-api.open-meteo.com/v1/search');
    geocode.search = new URLSearchParams({ name, count: '1', language: 'en', format: 'json' });
    const place = (await getJson(geocode.toString(), request)).results?.[0];
    if (!Number.isFinite(place?.latitude) || !Number.isFinite(place?.longitude)) throw new Error('City not found. Try adding the country name.');
    const endpoint = new URL('https://api.open-meteo.com/v1/forecast');
    endpoint.search = new URLSearchParams({ latitude: place.latitude, longitude: place.longitude, current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,precipitation,rain,snowfall', daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,sunrise,sunset', timezone: 'auto', forecast_days: '5' });
    const data = await getJson(endpoint.toString(), request);
    const current = data.current;
    const daily = data.daily;
    if (!Number.isFinite(current?.temperature_2m) || !daily) throw new Error('Weather data is unavailable. Please try again.');
    const value = {
      city: place.name, country: place.country, location: place.name, latitude: place.latitude, longitude: place.longitude,
      temperature: Math.round(current.temperature_2m), feelsLike: Math.round(current.apparent_temperature ?? current.temperature_2m),
      condition: conditions[current.weather_code] || 'Unknown', humidity: current.relative_humidity_2m,
      wind: current.wind_speed_10m, windSpeed: Math.round(current.wind_speed_10m || 0), precipitation: current.precipitation || 0,
      rain: current.rain || 0, snowfall: current.snowfall || 0, sunrise: daily.sunrise?.[0], sunset: daily.sunset?.[0],
      forecast: (daily.time || []).map((date, i) => ({ date, temperature: Math.round(daily.temperature_2m_max?.[i] || 0), minTemperature: Math.round(daily.temperature_2m_min?.[i] || 0), condition: conditions[daily.weather_code?.[i]] || 'Unknown', precipitationProbability: daily.precipitation_probability_max?.[i] || 0, precipitation: daily.precipitation_sum?.[i] || 0 })),
      provider: 'Open-Meteo', fetchedAt: new Date().toISOString(),
    };
    cache.set(key, { value, expiresAt: Date.now() + 600000 });
    if (cache.size > 20) cache.delete(cache.keys().next().value);
    return value;
  })();
  inFlight.set(key, operation);
  try { return await operation; } finally { inFlight.delete(key); }
};
