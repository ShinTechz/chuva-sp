import { fetchJson, SourceError } from '../lib/http.js';
import { MODELS, mergeModels } from '../lib/models.js';

export function weatherUrl([lon, lat], timezone) {
  const q = new URLSearchParams({
    latitude: lat, longitude: lon, timezone, forecast_days: 8,
    current: 'temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code,is_day',
    hourly: 'temperature_2m,precipitation_probability,wind_speed_10m,weather_code,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min',
  });
  return `https://api.open-meteo.com/v1/forecast?${q}${MODELS}`;
}

/** Tempo agora, próximas horas e 8 dias num ponto (Open-Meteo), para o cartão da tela inicial. */
export const getWeather = async (at, timezone) => parseWeather(await fetchJson('Open-Meteo', weatherUrl(at, timezone), { timeoutMs: 10_000, retries: 1 }));
export function parseWeather(r) {
  const c = r.current, h = mergeModels(r.hourly), d = mergeModels(r.daily);
  if (!c || !h?.time?.length || !d?.time?.length) throw new SourceError('Open-Meteo', 'tempo agora incompleto');
  return {
    now: { temp: c.temperature_2m, humidity: c.relative_humidity_2m, wind: c.wind_speed_10m, code: c.weather_code, day: !!c.is_day },
    hours: h.time.map((time, i) => ({ time, temp: h.temperature_2m[i], prob: h.precipitation_probability[i], wind: h.wind_speed_10m[i], code: h.weather_code[i], day: !!h.is_day[i] })),
    days: d.time.map((date, i) => ({ date, code: d.weather_code[i], max: d.temperature_2m_max[i], min: d.temperature_2m_min[i] })),
  };
}

/** As horas a partir de agora: a fonte fica em cache e o relógio anda. */
export function fromNow(w, nowLocal, n = 24) {
  const i = w.hours.findIndex((h) => h.time.slice(0, 13) === nowLocal.slice(0, 13));
  return i < 0 ? null : { ...w, hours: w.hours.slice(i, i + n), days: w.days.filter((d) => d.date >= nowLocal.slice(0, 10)) };
}
