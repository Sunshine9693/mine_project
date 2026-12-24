const axios = require('axios');
const { getOpenWeather } = require('./openWeatherService');
const { getFallbackWeather } = require('./weatherFallbackService');

const cache = new Map();
const CACHE_MS = 10 * 60 * 1000;
const inFlight = new Map();
const failures = new Map();
const MAX_CACHE_ENTRIES = 128;
const providerFailures = new Map();
const markProviderFailure = (provider, error) => {
  const status = error.response?.status || error.status;
  if (status === 400 || status === 404) return;
  const retry = error.retryAfter || error.response?.headers?.['retry-after'];
  const seconds = Number(retry);
  const retryAt = retry && !Number.isFinite(seconds) ? Date.parse(retry) : Date.now() + (Number.isFinite(seconds) ? seconds * 1000 : 0);
  providerFailures.set(provider, { until: Math.max(Date.now() + (status === 429 || status === 401 || status === 403 ? 300000 : 30000), retryAt || 0), error });
};

const weatherError = (code, message, status = 502) =>
  Object.assign(new Error(message), { code, status });

const normalizeCity = (city) => String(city || '')
  .trim()
  .replace(/^\s*can\s+you\s+tell\s+me\s+(?:the\s+)?/i, '')
  .replace(/^\s*(?:how(?:'s|\s+is)\s+)?/i, '')
  .replace(/^\s*(?:what(?:\s+about|(?:'s|\s+is))\s+)?(?:the\s+)?/i, '')
  .replace(/^\s*(?:weather|temperature|forecast|conditions?)\s+(?:in|for|of|at|near)\s+/i, '')
  .replace(/^\s*(?:is\s+it\s+)?(?:rain(?:ing)?|snow(?:ing)?|sunny|cloudy|clear)\s+(?:in|for|of|at|near)\s+/i, '')
  .replace(/\b(?:here|outside)\b/gi, '')
  .replace(/[?.!,]+$/g, '')
  .replace(/\s+(?:today|tomorrow|tonight|forecast|right now|outside|now)\s*$/i, '')
  .replace(/[?.!,]+$/g, '')
  .replace(/\s+/g, ' ')
  .slice(0, 100)
  .replace(/^\s+|\s+$/g, '');

const extractWeatherLocation = (message) => {
  if (!message) return null;

  const text = String(message).trim();
  let candidate = text.replace(/\s+/g, ' ');

  const prefixPatterns = [
    /^(?:what(?:'s|\s+is)|how(?:'s|\s+is)|tell\s+me|can\s+you\s+tell\s+me)\s+(?:the\s+)?/i,
    /^(?:weather|forecast|temperature|conditions?)\s+(?:in|for|of|at|near)\s+/i,
    /^(?:is\s+it\s+)?(?:rain(?:ing)?|snow(?:ing)?|sunny|cloudy|clear)\s+(?:in|for|of|at|near)\s+/i,
  ];

  for (const pattern of prefixPatterns) {
    candidate = candidate.replace(pattern, '');
  }

  const cleaned = normalizeCity(candidate);
  return cleaned || null;
};

const resolveWeatherLocation = ({ message, userLocation, fallbackCity }) => {
  const explicitLocation = extractWeatherLocation(message);
  if (explicitLocation) {
    return { explicit: explicitLocation, location: explicitLocation };
  }

  if (userLocation && Number.isFinite(userLocation.latitude) && Number.isFinite(userLocation.longitude)) {
    return { explicit: null, location: userLocation, fromUserLocation: true };
  }

  if (fallbackCity && String(fallbackCity).trim()) {
    return { explicit: null, location: String(fallbackCity).trim(), fromFallback: true };
  }

  return { explicit: null, location: null, fromFallback: false };
};

const getWeatherDescription = (code) => {
  const descriptions = {
    0: 'Clear sky',
    1: 'Mainly clear',
    2: 'Partly cloudy',
    3: 'Overcast',
    45: 'Fog',
    48: 'Depositing rime fog',
    51: 'Light drizzle',
    53: 'Moderate drizzle',
    55: 'Dense drizzle',
    56: 'Light freezing drizzle',
    57: 'Dense freezing drizzle',
    61: 'Slight rain',
    63: 'Moderate rain',
    65: 'Heavy rain',
    66: 'Light freezing rain',
    67: 'Heavy freezing rain',
    71: 'Slight snowfall',
    73: 'Moderate snowfall',
    75: 'Heavy snowfall',
    77: 'Snow grains',
    80: 'Slight rain showers',
    81: 'Moderate rain showers',
    82: 'Violent rain showers',
    85: 'Slight snow showers',
    86: 'Heavy snow showers',
    95: 'Thunderstorm',
    96: 'Thunderstorm with slight hail',
    99: 'Thunderstorm with heavy hail',
  };

  return descriptions[code] || 'Unknown';
};

const fetchWeather = async (cityOrLocation, userLocation = null) => {
  const explicitCoordinates = cityOrLocation && typeof cityOrLocation === 'object' && Number.isFinite(cityOrLocation.latitude) && Number.isFinite(cityOrLocation.longitude)
    ? cityOrLocation
    : null;

  const normalizedCity = explicitCoordinates ? '' : normalizeCity(cityOrLocation);

  console.log('[AURA Weather] Query city received:', cityOrLocation);
  console.log('[AURA Weather] Extracted location:', normalizedCity || 'none');
  console.log('[AURA Weather] User location provided:', userLocation ? { latitude: userLocation.latitude, longitude: userLocation.longitude } : 'none');

  if (!normalizedCity && !explicitCoordinates && !(userLocation && Number.isFinite(userLocation.latitude) && Number.isFinite(userLocation.longitude))) {
    throw weatherError(
      'WEATHER_LOCATION_REQUIRED',
      'I couldn\'t find that location. Please provide the city and country.',
      400
    );
  }

  const locationKey = explicitCoordinates
    ? `${explicitCoordinates.latitude},${explicitCoordinates.longitude}`
    : (normalizedCity || `${userLocation?.latitude ?? ''},${userLocation?.longitude ?? ''}` || 'current-location');

  const cacheKey = String(locationKey).toLowerCase();

  const cached = cache.get(cacheKey);

  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  let fallbackLocation;
  try {
    let latitude;
    let longitude;
    let location = null;

    if (explicitCoordinates) {
      latitude = explicitCoordinates.latitude;
      longitude = explicitCoordinates.longitude;
      console.log('[AURA Weather] Using explicit coordinates:', { latitude, longitude });
    } else if (normalizedCity) {
      console.log('[AURA Weather] Geocoding city request:', normalizedCity);
      const geoResponse = await axios.get(
        'https://geocoding-api.open-meteo.com/v1/search',
        {
          params: {
            name: normalizedCity,
            count: 1,
            language: 'en',
            format: 'json',
          },
          timeout: 6000,
        }
      );

      location = geoResponse.data?.results?.[0];

      console.log('[AURA Weather] Geocoded location result:', location ? {
        name: location.name,
        country: location.country,
        latitude: location.latitude,
        longitude: location.longitude,
      } : 'no match');

      if (!location) {
        throw weatherError(
          'WEATHER_CITY_NOT_FOUND',
          'I could not find that location. Please provide the city and country.',
          404
        );
      }

      ({ latitude, longitude } = location);
    } else if (userLocation && Number.isFinite(userLocation.latitude) && Number.isFinite(userLocation.longitude)) {
      latitude = userLocation.latitude;
      longitude = userLocation.longitude;
      console.log('[AURA Weather] Using browser geolocation:', { latitude, longitude });
    }

    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      throw weatherError(
        'WEATHER_LOCATION_REQUIRED',
        'I couldn\'t find that location. Please provide the city and country.',
        400
      );
    }

    const weatherLocation = location || {
      name: normalizedCity || 'Current location',
      country: userLocation?.country || 'Current location',
      latitude,
      longitude,
    };
    fallbackLocation = weatherLocation;

    console.log('[AURA Weather] Weather API latitude:', latitude);
    console.log('[AURA Weather] Weather API longitude:', longitude);
    console.log('[AURA Weather] Weather API location:', weatherLocation.name || 'Current location');

    // 2. Get weather data
    const weatherResponse = await axios.get(
      'https://api.open-meteo.com/v1/forecast',
      {
        params: {
          latitude,
          longitude,

          current: [
            'temperature_2m',
            'apparent_temperature',
            'relative_humidity_2m',
            'weather_code',
            'wind_speed_10m',
            'precipitation',
            'rain',
            'snowfall',
          ].join(','),

          daily: [
            'weather_code',
            'temperature_2m_max',
            'temperature_2m_min',
            'precipitation_probability_max',
            'precipitation_sum',
            'sunrise',
            'sunset',
          ].join(','),

          timezone: 'auto',
          forecast_days: 5,
        },

        timeout: 6000,
      }
    );

    const data = weatherResponse.data;

    const current = data?.current;
    const daily = data?.daily;
    if (!Number.isFinite(current?.temperature_2m) || !daily) throw new Error('Invalid weather provider response');

    // 3. Build 5-day forecast
    const forecast = (daily.time || []).map((date, index) => ({
      date,

      temperature: Math.round(
        daily.temperature_2m_max?.[index] ?? 0
      ),

      minTemperature: Math.round(
        daily.temperature_2m_min?.[index] ?? 0
      ),

      condition: getWeatherDescription(
        daily.weather_code?.[index]
      ),

      precipitationProbability:
        daily.precipitation_probability_max?.[index] ?? 0,

      precipitation:
        daily.precipitation_sum?.[index] ?? 0,
    }));

    // 4. Create clean AURA weather object
    const value = {
      city: weatherLocation.name,
      country: weatherLocation.country,
      location: weatherLocation.name,
      latitude,
      longitude,

      temperature: Math.round(current.temperature_2m),

      feelsLike: Math.round(
        current.apparent_temperature
      ),

      condition: getWeatherDescription(
        current.weather_code
      ),

      humidity: current.relative_humidity_2m,
      wind: current.wind_speed_10m,
      windSpeed: Math.round(
        current.wind_speed_10m
      ),

      precipitation: current.precipitation ?? 0,

      rain: current.rain ?? 0,

      snowfall: current.snowfall ?? 0,

      sunrise: daily.sunrise?.[0] || null,

      sunset: daily.sunset?.[0] || null,

      forecast,
      provider: 'Open-Meteo',
      fetchedAt: new Date().toISOString(),
    };

    // 5. Cache result
    cache.set(cacheKey, {
      value,
      expiresAt: Date.now() + CACHE_MS,
    });
    if (cache.size > MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value);

    return value;
  } catch (error) {
    // Preserve our custom errors
    if (error.code === 'WEATHER_CITY_NOT_FOUND') {
      throw error;
    }

    if (error.code === 'WEATHER_CITY_REQUIRED') {
      throw error;
    }

    console.error('[AURA Weather Error]:', error.message);
    console.log('[AURA Weather] API response status:', error.response?.status || 'n/a');

    if (error.response?.status === 429) {
      throw Object.assign(weatherError(
        'WEATHER_RATE_LIMITED',
        'Weather service is temporarily busy. Please try again shortly.',
        429
      ), { retryAfter: error.response?.headers?.['retry-after'], weatherLocation: fallbackLocation });
    }

    throw Object.assign(weatherError(
      'WEATHER_UNAVAILABLE',
      'Weather is temporarily unavailable. Please try again.',
      502
    ), { weatherLocation: fallbackLocation });
  }
};

const getWeather = async (cityOrLocation, userLocation = null) => {
  const coordinates = cityOrLocation && typeof cityOrLocation === 'object' ? cityOrLocation : userLocation;
  const city = typeof cityOrLocation === 'string' ? normalizeCity(cityOrLocation) : '';
  const location = city || coordinates;
  if (!city && !(Number.isFinite(coordinates?.latitude) && Number.isFinite(coordinates?.longitude))) throw weatherError('WEATHER_LOCATION_REQUIRED', 'Please enter a city and country.', 400);
  const key = (city || `${coordinates.latitude},${coordinates.longitude}`).toLowerCase();
  const cached = cache.get(key);
  if (cached?.expiresAt > Date.now()) return cached.value;
  if (inFlight.has(key)) return inFlight.get(key);
  const failure = failures.get(key);
  if (failure?.until > Date.now()) throw failure.error;
  const request = (async () => {
    try {
      let value, lastError, resolvedLocation;
      const providers = [
        ...(process.env.WEATHER_API_KEY ? [['OpenWeather', () => getOpenWeather(location, process.env.WEATHER_API_KEY)]] : []),
        ['Open-Meteo', () => fetchWeather(cityOrLocation, userLocation)],
        ['wttr.in', () => getFallbackWeather(resolvedLocation || location)],
      ];
      for (const [provider, fetch] of providers) {
        const cooldown = providerFailures.get(provider);
        if (cooldown?.until > Date.now()) { lastError = cooldown.error; continue; }
        try { value = await fetch(); providerFailures.delete(provider); break; }
        catch (error) {
          lastError = error;
          resolvedLocation = error.weatherLocation || resolvedLocation;
          markProviderFailure(provider, error);
        }
      }
      if (!value) throw lastError || weatherError('WEATHER_UNAVAILABLE', 'Weather is temporarily unavailable. Please try again.', 502);
      cache.set(key, { value, expiresAt: Date.now() + CACHE_MS });
      if (cache.size > MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value);
      failures.delete(key);
      return value;
    } catch (error) {
      // Brief cooldown prevents repeated clicks from hammering a busy provider.
      if (error.status !== 400 && error.status !== 404) {
        failures.set(key, { until: Date.now() + 30000, error });
        if (failures.size > MAX_CACHE_ENTRIES) failures.delete(failures.keys().next().value);
      }
      throw error;
    } finally { inFlight.delete(key); }
  })();
  inFlight.set(key, request);
  return request;
};

module.exports = {
  getWeather,
  normalizeCity,
  extractWeatherLocation,
  resolveWeatherLocation,
  CACHE_MS,
};
