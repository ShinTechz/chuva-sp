import { fetchJson, SourceError } from '../lib/http.js';

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function validateHourly(source, hourly, fields) {
  if (!hourly || !Array.isArray(hourly.time) || hourly.time.length === 0) throw new SourceError(source, 'série horária vazia');
  for (const f of fields) {
    if (!Array.isArray(hourly[f]) || hourly[f].length !== hourly.time.length) throw new SourceError(source, `campo ${f} ausente ou com tamanho errado`);
  }
}

/** Previsão horária por zona da região. Horários locais (America/Sao_Paulo) sem offset. */
export async function getForecast(region) {
  const lat = region.zones.map((z) => z.coords[1]).join(',');
  const lon = region.zones.map((z) => z.coords[0]).join(',');
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&hourly=precipitation,precipitation_probability,weather_code,apparent_temperature&current=precipitation,weather_code,temperature_2m,apparent_temperature,wind_speed_10m,wind_direction_10m,wind_gusts_10m` +
    `&timezone=${encodeURIComponent(region.timezone)}&forecast_days=3&past_hours=1`;
  const raw = await fetchJson('Open-Meteo', url);
  const list = Array.isArray(raw) ? raw : [raw];
  if (list.length !== region.zones.length) throw new SourceError('Open-Meteo', 'número de zonas na resposta não confere');
  const zones = {};
  list.forEach((r, i) => {
    validateHourly('Open-Meteo', r.hourly, ['precipitation', 'precipitation_probability', 'weather_code', 'apparent_temperature']);
    const z = region.zones[i];
    zones[z.id] = {
      utcOffsetSeconds: r.utc_offset_seconds,
      current: r.current ? {
        time: r.current.time,
        precipitation: num(r.current.precipitation),
        weatherCode: num(r.current.weather_code),
        temperature: num(r.current.temperature_2m),
        feels: num(r.current.apparent_temperature),
        windKmh: num(r.current.wind_speed_10m),
        windDir: num(r.current.wind_direction_10m),
        gustKmh: num(r.current.wind_gusts_10m),
      } : null,
      hours: r.hourly.time.map((t, k) => ({
        time: t,
        precipitation: num(r.hourly.precipitation[k]),
        probability: num(r.hourly.precipitation_probability[k]),
        weatherCode: num(r.hourly.weather_code[k]),
        feels: num(r.hourly.apparent_temperature[k]),
      })),
    };
  });
  return { zones, modelNote: 'Modelo "best match" do Open-Meteo (combina ECMWF, GFS e outros).' };
}

/** Nível do mar previsto (inclui maré astronômica) do Open-Meteo Marine. */
export async function getTide(region) {
  const [lon, lat] = region.tide.coords;
  const url = `https://marine-api.open-meteo.com/v1/marine?latitude=${lat}&longitude=${lon}` +
    `&hourly=sea_level_height_msl&timezone=${encodeURIComponent(region.timezone)}&forecast_days=3`;
  const r = await fetchJson('Open-Meteo Marine', url);
  validateHourly('Open-Meteo Marine', r.hourly, ['sea_level_height_msl']);
  const hours = r.hourly.time.map((t, k) => ({ time: t, level: num(r.hourly.sea_level_height_msl[k]) }));
  const levels = hours.map((h) => h.level).filter((v) => v !== null).sort((a, b) => a - b);
  if (levels.length < 12) throw new SourceError('Open-Meteo Marine', 'poucos valores válidos de maré');
  const q = (p) => levels[Math.min(levels.length - 1, Math.floor(p * levels.length))];
  return {
    hours,
    highThreshold: +q(region.tide.highQuantile).toFixed(2),
    min: levels[0],
    max: levels.at(-1),
    gridPoint: [r.longitude, r.latitude],
  };
}
