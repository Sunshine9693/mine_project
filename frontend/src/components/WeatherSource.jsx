import React from 'react';

const providers = {
  'Open-Meteo': ['Open-Meteo', 'https://open-meteo.com/'],
  OpenWeather: ['OpenWeather', 'https://openweathermap.org/'],
  'wttr.in': ['wttr.in / WorldWeatherOnline', 'https://wttr.in/'],
};

export default function WeatherSource({ weather }) {
  const provider = providers[weather?.provider];
  if (!provider) return null;
  const fetched = weather.fetchedAt && new Date(weather.fetchedAt);
  return <div className="mt-3 text-xs text-aura-text-secondary">
    Weather data: <a className="underline" href={provider[1]} target="_blank" rel="noopener noreferrer">{provider[0]}</a>
    {weather.geocodingProvider === 'Photon' && <> · Location: <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a></>}
    {weather.geocodingProvider === 'Open-Meteo' && <> · Location: <a className="underline" href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer">GeoNames</a></>}
    {fetched && Number.isFinite(fetched.getTime()) && <span className="block mt-1">Retrieved {fetched.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>}
  </div>;
}
