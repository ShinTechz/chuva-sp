import { config } from './config.js';
import { nearestGridPoint } from './lib/geo.js';
import { mergeModels } from './lib/models.js';
import { buildHazards, nowLocalIn, periodWindow } from './lib/risk.js';
import { newsStatus } from './news.js';
import { hasFloodData, newsAt, riverLevels, state, stateOutline, statePoints } from './regions/index.js';
import { gaugesFor, getStateGauges, normalizeStations } from './sources/cemaden.js';
import { release as companiesFrom } from './sources/companies.js';
import { alertsFor, getAlerts } from './sources/inmet.js';
import { forecastUrl, getForecast, getTide, parseForecast } from './sources/openMeteo.js';
import { cityHours, getRainGrid, gridUrl, parseGrid, summarizeGrid } from './sources/rainGrid.js';
import { backupGrid } from './sources/metNorway.js';
import { exactPositions, getLevels, getRain, rainStations, riverStations } from './sources/sibh.js';
import { cache, reports as reportStore } from './store.js';

// Junta as fontes (cada uma com seu cache) na situação de uma cidade.
const meta = (name, url, r, extra = {}) => ({ name, url, fetchedAt: r.fetchedAt ? new Date(r.fetchedAt).toISOString() : null, stale: r.stale, error: r.error, ...extra });

export const loadGrid = (region) => cache.get(`grid:${region.id}`, config.ttl.rainGrid, () => getRainGrid(region));
export const loadStateGrid = () => cache.get('grid:sp', config.ttl.stateGrid, () => getRainGrid(state, statePoints, 2));
/** Chuva medida no estado: CEMADEN mais as estações dos outros órgãos no SP Águas. Uma fonte fora do ar não derruba a outra. */
export async function loadStateGauges() {
  const [cemaden, h1, h24] = await Promise.all([
    cache.get('gauges', config.ttl.live, () => getStateGauges()),
    cache.get('sibh:1', config.ttl.live, () => getRain(1)),
    cache.get('sibh:24', config.ttl.gaugesDay, () => getRain(24)),
  ]);
  const stale = state.cemaden.staleAfterMin;
  const data = cemaden.data || h1.data ? [...(cemaden.data ? exactPositions(normalizeStations(cemaden.data, state), h1.data) : []), ...(h1.data ? rainStations(h1.data, h24.data, stale) : [])] : null;
  return { data, cemaden, sibh: h1 };
}
export async function loadRivers() {
  const r = await cache.get('rivers', config.ttl.live, getLevels);
  return r.data ? riverStations(r.data, riverLevels, state.cemaden.staleAfterMin) : [];
}

export async function loadSources(region) {
  const [forecast, tide, rawGauges, grid, alerts] = await Promise.all([
    cache.get(`forecast:${region.id}`, config.ttl.forecast, () => getForecast(region)),
    region.tide ? cache.get(`tide:${region.id}`, config.ttl.tide, () => getTide(region)) : { data: null, error: null },
    loadStateGauges(),
    loadGrid(region),
    cache.get('alerts', config.ttl.alerts, getAlerts),
  ]);
  const gauges = { ...rawGauges, data: rawGauges.data && gaugesFor(rawGauges.data, region) };
  return { forecast, tide, gauges, grid, alerts };
}

/** Zonas do mapa para o estado: chuva e calor previstos em cada ponto da malha. A chuva medida fica nos pluviômetros, sem misturar. */
export async function zones(periodId, found) {
  const grid = orDirect(await loadStateGrid(), found?.grid, (raw) => parseGrid(statePoints, raw));
  if (!grid.data) return { direct: { grid: gridUrl(state, statePoints, 2) } };
  const w = periodWindow(grid.data[0].hours, periodId, nowLocalIn(state.timezone));
  return { period: periodId, outline: stateOutline, points: summarizeGrid(grid.data, w.hours.map((h) => h.time)), fetchedAt: new Date(grid.fetchedAt).toISOString() };
}

/** Pontos com registro fora das cidades de saída e chegada, com o risco pela malha do estado. */
export function midwayHazards(points, grid, stations, reports, periodId, nowLocal) {
  const forecast = { zones: Object.fromEntries(points.map((p) => [p.id, nearestGridPoint(grid, p.coords)]).filter(([, g]) => g)) };
  return buildHazards({ region: { floodPoints: points.map((p) => ({ ...p, zone: p.id })) }, forecast, gauges: { stations }, reports, periodId, nowLocal })
    .filter((h) => h.kind !== 'relato');
}

/** Tempo agora (temperatura e vento) na zona da orla, ou na primeira zona com dado. */
function weatherNow(region, forecast) {
  const zones = forecast?.zones || {};
  const z = zones.orla?.current?.temperature != null ? zones.orla : Object.values(zones).find((x) => x.current?.temperature != null);
  if (!z) return null;
  const c = z.current;
  return { time: c.time, temperature: c.temperature, windKmh: c.windKmh, windDir: c.windDir, gustKmh: c.gustKmh, precipitation: c.precipitation };
}

/** Previsão da cidade; se ela falhar ou envelhecer, a malha do estado cobre (mais grossa), para o risco não virar "nenhum" em silêncio. */
async function forecastOr(region, forecast, stateGrid) {
  if (!missing(forecast)) return forecast;
  const g = stateGrid || await loadStateGrid();
  if (!g.data || (forecast.data && g.stale)) return forecast;
  const zones = Object.fromEntries(region.zones.map((z) => [z.id, { current: null, hours: nearestGridPoint(g.data, z.coords).hours }]));
  return { ...forecast, fetchedAt: g.fetchedAt, data: { modelNote: g.backup ? 'MET Norway' : 'malha do estado', zones } };
}

/**
 * O Open-Meteo recusa servidores que dividem endereço, como o do Render. Aí `direct` diz ao aparelho o que perguntar, e ele manda em `found`.
 * O que vem do aparelho só vale para a resposta dele: nunca entra no cache nem no banco.
 */
const HOUR = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/, DAY = /^\d{4}-\d\d-\d\d$/;
/** O pedido mais longo tem 8 dias de horas (192): série maior ou com hora torta não veio do Open-Meteo. Confere depois de juntar os modelos, que é o que o cálculo lê. */
const series = (block, format) => { const { time } = mergeModels(block); return Array.isArray(time) && time.length <= 200 && time.every((t) => format.test(t)); };
const plausible = (found) => [].concat(found).every(({ hourly, daily }) => series(hourly, HOUR) && (!daily || series(daily, DAY)));
const fromDevice = (found, parse) => {
  if (!found) return null;
  try { return plausible(found) && { data: parse(found), fetchedAt: Date.now(), stale: false, error: null }; } catch { return null; }
};
export const orDirect = (source, found, parse) => ((!source.data || source.stale) && fromDevice(found, parse)) || source;
export const missing = (source) => !source.data || source.stale;

/** Pontos da malha que cobrem uma viagem: as duas pontas (a cerca de 1 km, a posição exata não sai) e o estado no meio do caminho. */
export function tripPoints(from, to) {
  const box = [0, 1].map((i) => [Math.min(from[i], to[i]) - 0.4, Math.max(from[i], to[i]) + 0.4]);
  return [...[from, to].map((p) => p.map((n) => +n.toFixed(2))), ...statePoints.filter((p) => box.every(([a, b], i) => p[i] >= a && p[i] <= b))];
}

/** `stateGrid`: a malha do estado já resolvida por quem chama; sem ela, vale a do cache. */
export async function conditions(region, periodId, at = region.center, found = {}, stateGrid = null) {
  const { forecast: cached, tide, gauges, grid, alerts } = await loadSources(region);
  const own = orDirect(cached, found.forecast, (raw) => parseForecast(region, raw));
  const near = at.map((n) => +n.toFixed(2)); // ~1 km: a posição exata não sai para as fontes
  const wide = stateGrid || await loadStateGrid();
  const fallback = (!stateGrid && missing(wide) && (missing(own) || (missing(grid) && !found.spot)) && await backupGrid([near])) || wide;
  const forecast = await forecastOr(region, own, fallback);
  const nowLocal = nowLocalIn(region.timezone);
  const reports = reportStore.list(region.id);
  const hazards = buildHazards({ region, forecast: forecast.data, gauges: gauges.data, reports, periodId, nowLocal });
  // janela do período por zona, já recortada (o front não repete a regra)
  const windows = {};
  for (const [zid, z] of Object.entries(forecast.data?.zones || {})) windows[zid] = periodWindow(z.hours, periodId, nowLocal);
  const anyWindow = Object.values(windows)[0];
  const rainGrid = grid.data && anyWindow ? summarizeGrid(grid.data, anyWindow.hours.map((h) => h.time)) : null;
  // o ponto da malha mais perto da pessoa (ou do centro): o pior da região inteira trazia chuva da serra para a cidade
  const spotGrid = orDirect(grid.data && !(grid.stale && !fallback.stale) ? grid : fallback, found.spot, (raw) => parseGrid([near], raw));
  const spot = nearestGridPoint(spotGrid.data, at);
  const direct = { ...(missing(own) && { forecast: forecastUrl(region) }), ...((missing(spotGrid) || spotGrid.backup) && { spot: gridUrl(region, [near]) }) };
  return {
    direct,
    region: region.id,
    period: periodId,
    nowLocal,
    generatedAt: new Date().toISOString(),
    forecast: forecast.data ? { modelNote: forecast.data.modelNote, current: Object.fromEntries(Object.entries(forecast.data.zones).map(([k, z]) => [k, z.current])) } : null,
    windows,
    rainGrid,
    hourly: cityHours(spot && [spot], nowLocal),
    tide: tide.data,
    weather: weatherNow(region, forecast.data),
    gauges: gauges.data,
    hazards,
    reports,
    alerts: alertsFor(alerts.data, region.ibge, nowLocal),
    sources: [
      meta('Open-Meteo (previsão por hora)', 'https://open-meteo.com/', forecast, { kind: 'previsao' }),
      ...(region.tide ? [meta('Open-Meteo Marine (nível do mar)', 'https://open-meteo.com/en/docs/marine-weather-api', tide, { kind: 'previsao' })] : []),
      ...(fallback.backup ? [{ name: 'MET Norway (previsão reserva)', url: 'https://api.met.no/doc/License', fetchedAt: new Date(fallback.fetchedAt).toISOString(), stale: false, error: null, kind: 'previsao', note: 'Instituto de meteorologia da Noruega, licença CC BY 4.0. Entra quando o Open-Meteo não responde.' }] : []),
      meta('Open-Meteo (grade de chuva no mapa)', 'https://open-meteo.com/', grid, { kind: 'previsao' }),
      meta('CEMADEN (pluviômetros)', 'https://mapainterativo.cemaden.gov.br/', gauges.cemaden, { kind: 'medido' }),
      meta('SP Águas (pluviômetros e nível dos rios)', 'https://cth.daee.sp.gov.br/sibh/', gauges.sibh, { kind: 'medido', note: 'Reúne SP Águas, SABESP, SAISP e ANA.' }),
      meta('INMET (avisos oficiais)', 'https://avisos.inmet.gov.br/', alerts, { kind: 'aviso' }),
      { name: 'Jornais e prefeituras (ruas que alagaram desde 2024)', url: null, fetchedAt: newsAt, stale: false, error: newsStatus.error, kind: 'historico', note: 'Coleta automática, uma vez por dia.' },
      { name: 'ARTESP (rodovias que alagaram desde 2020)', url: 'https://dadosabertos.artesp.sp.gov.br/dataset/ocorrencias', fetchedAt: null, stale: false, error: null, kind: 'historico', note: 'Registros das concessionárias, licença CC BY. Entra o trecho que alagou em dois dias ou mais.' },
      ...(companiesFrom() ? [{ name: 'Overture Maps (empresas na busca)', url: 'https://docs.overturemaps.org/attribution/', fetchedAt: null, stale: false, error: null, kind: 'cadastro', note: `Base de ${companiesFrom()}, com dados da Meta, da Microsoft e da Foursquare. Empresa que mudou pode aparecer no endereço antigo.` }] : []),
      { name: 'Pontos históricos de alagamento', url: null, fetchedAt: null, stale: false, error: null, kind: 'historico', note: region.id === 'santos' ? 'Notícias e decreto municipal.' : region.id === 'sao-paulo' ? 'Ocorrências da Prefeitura (GeoSampa).' : hasFloodData(region.id) ? 'Setores de risco do Serviço Geológico do Brasil.' : 'Sem registro oficial aberto para esta cidade.' },
    ],
  };
}
