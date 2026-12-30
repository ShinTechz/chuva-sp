import { config } from '../config.js';
import { fetchJson, SourceError } from '../lib/http.js';
import { addHours, heatIndex } from '../lib/zones.js';
import { cache } from '../store.js';

// Previsão reserva, do instituto de meteorologia da Noruega (dados CC BY 4.0), para quando o Open-Meteo não responde nem ao servidor nem ao aparelho.
// Traz milímetros por hora, sem chance de chuva para cá. Regras de uso: https://api.met.no/doc/TermsOfService
const MAX_POINTS = 18; // uma consulta por ponto, e o limite deles é de 20 por segundo

/** Símbolo do MET Norway no código da OMM que o app já usa. */
export function codeOf(symbol = '') {
  if (symbol.includes('thunder')) return 95;
  if (/rain|sleet|snow/.test(symbol)) return symbol.startsWith('light') ? 61 : symbol.startsWith('heavy') ? 65 : 63;
  return { clearsky: 0, fair: 1, partlycloudy: 2, cloudy: 3, fog: 45 }[symbol.split('_')[0]] ?? null;
}

/** As horas com previsão hora a hora (cerca de dois dias), no horário de São Paulo. */
export function parseMet(raw) {
  const hours = (raw?.properties?.timeseries || []).filter((t) => t.data?.next_1_hours).map(({ time, data }) => {
    const now = data.instant.details, local = addHours(time.slice(0, 16), -3); // SP não tem horário de verão desde 2019
    const symbol = data.next_1_hours.summary?.symbol_code, h = +local.slice(11, 13);
    return {
      time: local, precipitation: data.next_1_hours.details?.precipitation_amount ?? null, probability: null, heat: heatIndex(now.air_temperature, now.relative_humidity),
      temp: now.air_temperature, humidity: now.relative_humidity, wind: now.wind_speed * 3.6, code: codeOf(symbol), day: symbol?.includes('_') ? symbol.endsWith('_day') : h >= 6 && h < 18,
    };
  });
  if (!hours.length) throw new SourceError('MET Norway', 'série horária vazia');
  return hours;
}

const hoursAt = ([lon, lat]) => cache.get(`met:${lat},${lon}`, config.ttl.forecast, async () => parseMet(await fetchJson('MET Norway', `https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}`, { timeoutMs: 6000, retries: 0 })));

/** A malha de chuva nestes pontos, no formato da do Open-Meteo, ou null se algum não respondeu. Os dois primeiros (as pontas da viagem) sempre entram. */
export async function backupGrid(points) {
  // shortcut: viagem que cruza o estado usa um a cada tantos pontos do meio; pedir em levas se a chuva do caminho sair grossa demais
  const middle = points.slice(2), step = Math.ceil(middle.length / (MAX_POINTS - 2)) || 1;
  const asked = [...points.slice(0, 2), ...middle.filter((_, i) => i % step === 0)];
  const got = await Promise.all(asked.map(hoursAt));
  if (got.some((r) => !r.data || r.stale)) return null;
  return { data: got.map((r, i) => ({ coords: asked[i], hours: r.data })), fetchedAt: Math.min(...got.map((r) => r.fetchedAt)), stale: false, error: null, backup: true };
}

/** O cartão do tempo, sem os próximos dias: a série deles começa agora e daria a máxima e a mínima de hoje erradas. */
export async function backupWeather(at) {
  const { data, stale } = await hoursAt(at);
  if (!data || stale) return null;
  const { temp, humidity, wind, code, day } = data[0];
  return { data: { now: { temp, humidity, wind, code, day }, hours: data.map(({ precipitation, probability, ...h }) => ({ ...h, prob: probability, mm: precipitation })), days: [], backup: true } };
}
