const axios = require('axios');

// An optional authenticated provider avoids depending entirely on shared-IP
// quotas on the public Open-Meteo service. Keep this API key server-side.
const getOpenWeather = async (location, apiKey) => {
  const coordinates = typeof location === 'object' && location ? location : null;
  const params = coordinates ? { lat: coordinates.latitude, lon: coordinates.longitude } : { q: location };
  const { data } = await axios.get('https://api.openweathermap.org/data/2.5/weather', {
    params: { ...params, appid: apiKey, units: 'metric' }, timeout: 10000,
  });
  if (!Number.isFinite(data?.main?.temp) || !Number.isFinite(data?.coord?.lat) || !Number.isFinite(data?.coord?.lon)) throw new Error('Invalid weather provider response');
  return {
    city: data.name, country: data.sys?.country || '', location: data.name,
    latitude: data.coord.lat, longitude: data.coord.lon,
    temperature: Math.round(data.main.temp), feelsLike: Math.round(data.main.feels_like ?? data.main.temp),
    condition: data.weather?.[0]?.description || 'Unknown', humidity: data.main.humidity,
    wind: (data.wind?.speed || 0) * 3.6, windSpeed: Math.round((data.wind?.speed || 0) * 3.6),
    precipitation: data.rain?.['1h'] || data.snow?.['1h'] || 0,
    rain: data.rain?.['1h'] || 0, snowfall: data.snow?.['1h'] || 0,
    sunrise: data.sys?.sunrise ? new Date(data.sys.sunrise * 1000).toISOString() : null,
    sunset: data.sys?.sunset ? new Date(data.sys.sunset * 1000).toISOString() : null,
    forecast: [], provider: 'OpenWeather', fetchedAt: new Date().toISOString(),
  };
};
module.exports = { getOpenWeather };
