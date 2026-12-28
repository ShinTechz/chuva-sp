import http from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, extname, normalize } from 'node:path';
import { WebSocketServer } from 'ws';
import { config } from './config.js';
import { createCache } from './lib/cache.js';
import { haversine, nearestGridPoint } from './lib/geo.js';
import { getRegion, defaultRegion, publicRegion, cityList, newsAt, cityAt, stateBbox, stateOutline, state, statePoints, pointsIn, riverLevels } from './regions/index.js';
import { getForecast, getTide } from './sources/openMeteo.js';
import { getStateGauges, gaugesFor, normalizeStations } from './sources/cemaden.js';
import { getRain, getLevels, rainStations, riverStations, exactPositions } from './sources/sibh.js';
import { getAlerts, alertsFor } from './sources/inmet.js';
import { getRainGrid, summarizeGrid, cityHours } from './sources/rainGrid.js';
import { geocode, reverse } from './sources/geocode.js';
import { planRoute, describe, nameHighways, labelRoutes, tradeOff } from './sources/routing.js';
import { getPois, POI_Z } from './sources/poi.js';
import { getWeather, fromNow } from './sources/weather.js';
import { exposure, worstExposure, departures, HEAVY } from './lib/zones.js';
import { buildHazards, reportHazards, nowLocalIn, periodWindow } from './lib/risk.js';
import { PERIODS } from './lib/periods.js';
import { keepNewsFresh, newsStatus } from './news.js';
import { createReportStore, createRateLimiter, validateReport, ValidationError } from './reports.js';
import { openDb } from './db.js';

const here = dirname(fileURLToPath(import.meta.url));
const DIST = join(here, '..', 'dist');
const serveDist = process.argv.includes('--serve-dist');

// só previsão vai para o disco: nunca buscas de endereço nem rotas
const cache = createCache(undefined, { file: join(config.dataDir, 'cache.json'), keep: (k) => /^(grid|forecast|tide|poi):/.test(k) });
const db = openDb(join(config.dataDir, 'chuva.db'));
const store = createReportStore({ db, ttlMs: config.reports.ttlMs });
const byDevice = createRateLimiter({ max: config.reports.maxPerDevice, windowMs: config.reports.windowMs, minIntervalMs: config.reports.minIntervalMs });
const byIp = createRateLimiter({ max: config.reports.maxPerIp, windowMs: config.reports.windowMs });
const votesByIp = createRateLimiter({ max: config.reports.maxVotesPerIp, windowMs: config.reports.windowMs });
const salt = randomUUID();
// o aparelho inventa o próprio id, então o voto conta por rede. Só o resumo com sal vai para o banco, nunca o IP.
// shortcut: atrás de um proxy todos parecem a mesma rede; ao publicar, ler o IP que o proxy informar
const voterOf = (ip) => createHash('sha256').update(salt + ip).digest('hex').slice(0, 16);

// ---------- dados ----------
const meta = (name, url, r, extra = {}) => ({ name, url, fetchedAt: r.fetchedAt ? new Date(r.fetchedAt).toISOString() : null, stale: r.stale, error: r.error, ...extra });

const loadGrid = (region) => cache.get(`grid:${region.id}`, config.ttl.rainGrid, () => getRainGrid(region));
const loadStateGrid = () => cache.get('grid:sp', config.ttl.stateGrid, () => getRainGrid(state, statePoints, 2));
/** Chuva medida no estado: CEMADEN mais as estações dos outros órgãos no SP Águas. Uma fonte fora do ar não derruba a outra. */
async function loadStateGauges() {
  const [cemaden, h1, h24] = await Promise.all([
    cache.get('gauges', config.ttl.live, () => getStateGauges()),
    cache.get('sibh:1', config.ttl.live, () => getRain(1)),
    cache.get('sibh:24', config.ttl.gaugesDay, () => getRain(24)),
  ]);
  const stale = state.cemaden.staleAfterMin;
  const data = cemaden.data || h1.data ? [...(cemaden.data ? exactPositions(normalizeStations(cemaden.data, state), h1.data) : []), ...(h1.data ? rainStations(h1.data, h24.data, stale) : [])] : null;
  return { data, cemaden, sibh: h1 };
}
async function loadRivers() {
  const r = await cache.get('rivers', config.ttl.live, getLevels);
  return r.data ? riverStations(r.data, riverLevels, state.cemaden.staleAfterMin) : [];
}

async function loadSources(region) {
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
async function zones(periodId) {
  const grid = await loadStateGrid();
  if (!grid.data) return null;
  const w = periodWindow(grid.data[0].hours, periodId, nowLocalIn(state.timezone));
  return { period: periodId, outline: stateOutline, points: summarizeGrid(grid.data, w.hours.map((h) => h.time)), fetchedAt: new Date(grid.fetchedAt).toISOString() };
}

/** Pontos com registro fora das cidades de saída e chegada, com o risco pela malha do estado. */
function midwayHazards(points, grid, stations, reports, periodId, nowLocal) {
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

/** Previsão da cidade; se ela falhar, a malha do estado cobre (mais grossa), para o risco não virar "nenhum" em silêncio. */
async function forecastOr(region, forecast) {
  if (forecast.data) return forecast;
  const g = await loadStateGrid();
  if (!g.data) return forecast;
  const zones = Object.fromEntries(region.zones.map((z) => [z.id, { current: null, hours: nearestGridPoint(g.data, z.coords).hours }]));
  return { ...forecast, fetchedAt: g.fetchedAt, data: { modelNote: 'malha do estado', zones } };
}

async function conditions(region, periodId, at = region.center) {
  const { forecast: own, tide, gauges, grid, alerts } = await loadSources(region);
  const forecast = await forecastOr(region, own);
  const nowLocal = nowLocalIn(region.timezone);
  const reports = store.list(region.id);
  const hazards = buildHazards({ region, forecast: forecast.data, gauges: gauges.data, reports, periodId, nowLocal });
  // janela do período por zona, já recortada (o front não repete a regra)
  const windows = {};
  for (const [zid, z] of Object.entries(forecast.data?.zones || {})) windows[zid] = periodWindow(z.hours, periodId, nowLocal);
  const anyWindow = Object.values(windows)[0];
  const rainGrid = grid.data && anyWindow ? summarizeGrid(grid.data, anyWindow.hours.map((h) => h.time)) : null;
  // o ponto da malha mais perto da pessoa (ou do centro): o pior da região inteira trazia chuva da serra para a cidade
  const spot = nearestGridPoint(grid.data || (await loadStateGrid()).data, at);
  return {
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
      meta('Open-Meteo (grade de chuva no mapa)', 'https://open-meteo.com/', grid, { kind: 'previsao' }),
      meta('CEMADEN (pluviômetros)', 'https://mapainterativo.cemaden.gov.br/', gauges.cemaden, { kind: 'medido' }),
      meta('SP Águas (pluviômetros e nível dos rios)', 'https://cth.daee.sp.gov.br/sibh/', gauges.sibh, { kind: 'medido', note: 'Reúne SP Águas, SABESP, SAISP e ANA.' }),
      meta('INMET (avisos oficiais)', 'https://avisos.inmet.gov.br/', alerts, { kind: 'aviso' }),
      { name: 'Jornais e prefeituras (ruas que alagaram desde 2024)', url: null, fetchedAt: newsAt, stale: false, error: newsStatus.error, kind: 'historico', note: 'Coleta automática, uma vez por dia.' },
      { name: 'Pontos históricos de alagamento', url: null, fetchedAt: null, stale: false, error: null, kind: 'historico', note: region.id === 'santos' ? 'Notícias e decreto municipal.' : region.id === 'sao-paulo' ? 'Ocorrências da Prefeitura (GeoSampa).' : region.floodPoints.length ? 'Setores de risco do Serviço Geológico do Brasil.' : 'Sem registro oficial aberto para esta cidade.' },
    ],
  };
}

// ---------- WebSocket ----------
const clients = new Set();
/** Cidades com alguém olhando agora: só elas são atualizadas em segundo plano. */
const watched = () => [...new Set([...clients].map((ws) => ws.region))];
function broadcast(regionId, msg) {
  const data = JSON.stringify(msg);
  for (const ws of clients) if (ws.region === regionId && ws.readyState === 1) ws.send(data);
}

// ---------- medições ao vivo ----------
let snap = null; // id -> estação de chuva da última leitura
let rivers = [];
const liveMessage = (stations, full = false) => JSON.stringify({ type: 'live', full, stations: stations.map(({ positionPrecision, ...s }) => ({ ...s, approx: positionPrecision === 'aproximada' })), rivers }); // eslint-disable-line no-unused-vars
const sendAll = (data) => { for (const ws of clients) if (ws.readyState === 1) ws.send(data); };
const mark = (s) => `${s.lastReadingAt}|${s.acc.h1}|${s.acc.h24}|${s.online}`;

/** Consulta as fontes e manda só as estações que mudaram. Roda apenas com alguém olhando. */
async function pollLive() {
  if (!clients.size || config.offline) return;
  const [{ data }, levels] = await Promise.all([loadStateGauges(), loadRivers()]);
  if (!data) return;
  const next = new Map(data.filter((s) => s.coords).map((s) => [s.id, s]));
  // estação que saiu da resposta parou de transmitir: vai como desligada
  for (const [id, s] of snap || []) if (!next.has(id)) next.set(id, { ...s, online: false });
  const changed = [...next.values()].filter((s) => { const old = snap?.get(s.id); return !old || mark(old) !== mark(s); });
  const riversChanged = JSON.stringify(levels) !== JSON.stringify(rivers);
  const heavy = (s) => s?.online && s.acc.h1 >= HEAVY;
  const alarm = changed.some((s) => heavy(s) !== heavy(snap?.get(s.id)));
  const first = !snap;
  snap = next; rivers = levels;
  if (changed.length || riversChanged) sendAll(liveMessage(changed, first));
  // chuva forte começou ou parou em algum lugar: a situação das ruas também muda
  if (alarm && !first) for (const id of watched()) broadcast(id, { type: 'conditions:changed', at: new Date().toISOString() });
}

// ---------- HTTP helpers ----------
const json = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
};
const fail = (res, status, message, extra = {}) => json(res, status, { error: message, ...extra });

async function readBody(req, limit = 4096) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new ValidationError('Corpo grande demais.', 413);
    chunks.push(c);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { throw new ValidationError('JSON inválido.'); }
}

const parseCoords = (s) => {
  const m = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(String(s || ''));
  if (!m) return null;
  const lon = Number(m[1]), lat = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? [lon, lat] : null;
};
const clientIp = (req) => req.socket.remoteAddress || 'desconhecido';

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.ico': 'image/x-icon' };
async function serveStatic(req, res, pathname) {
  const safe = normalize(decodeURIComponent(pathname)).replace(/^([/\\])+/, '').replace(/^(\.\.[/\\])+/, '');
  let file = join(DIST, safe);
  if (!file.startsWith(DIST)) return fail(res, 403, 'Proibido');
  try {
    if (!(await stat(file)).isFile()) throw new Error();
  } catch { file = join(DIST, 'index.html'); }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream', 'cache-control': file.includes(`${join('dist', 'assets')}`) ? 'public, max-age=31536000, immutable' : 'no-cache' });
    res.end(body);
  } catch { fail(res, 404, 'Rode "npm run build" antes de "npm start".'); }
}

// ---------- rotas ----------
async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  const region = getRegion(url.searchParams.get('region') || defaultRegion);

  if (p.startsWith('/api/') && !region) return fail(res, 404, 'Região desconhecida.');

  if (req.method === 'GET' && p === '/api/regions') {
    return json(res, 200, { cities: cityList, default: defaultRegion, periods: PERIODS });
  }
  if (req.method === 'GET' && p === '/api/region') {
    if (!url.searchParams.has('at')) return json(res, 200, { region: publicRegion(region) });
    const at = parseCoords(url.searchParams.get('at'));
    const id = at && cityAt(at);
    if (!id) return fail(res, 404, 'Esse ponto está fora do estado de São Paulo.');
    return json(res, 200, { region: publicRegion(getRegion(id)) });
  }
  if (req.method === 'GET' && p === '/api/conditions') {
    const period = url.searchParams.get('period') || 'agora';
    if (!PERIODS[period]) return fail(res, 400, `Período inválido. Use ${Object.keys(PERIODS).join(', ')}.`);
    const at = parseCoords(url.searchParams.get('at'));
    const spot = at && cityAt(at) === region.id ? at : region.center;
    // ~1 km basta para o tempo, e a posição exata não sai para o Open-Meteo
    const near = spot.map((n) => +n.toFixed(2));
    const [c, w] = await Promise.all([conditions(region, period, spot), cache.get(`forecast:tempo:${near}`, config.ttl.forecast, () => getWeather(near, region.timezone))]);
    return json(res, 200, { ...c, now: w.data && fromNow(w.data, c.nowLocal), hazards: c.hazards.map((h) => ({ ...h, poly: undefined })) }); // os contornos já vão em /api/region
  }
  if (req.method === 'GET' && p === '/api/zones') {
    const period = url.searchParams.get('period') || 'agora';
    if (!PERIODS[period]) return fail(res, 400, `Período inválido. Use ${Object.keys(PERIODS).join(', ')}.`);
    const z = await zones(period);
    return z ? json(res, 200, z) : fail(res, 502, 'A previsão do estado não respondeu.');
  }
  if (req.method === 'GET' && p === '/api/history') {
    const region = getRegion(url.searchParams.get('region') || defaultRegion);
    if (!region) return fail(res, 404, 'Cidade desconhecida.');
    return json(res, 200, { rows: db.history(region.id), totals: db.totals() });
  }
  if (req.method === 'GET' && p === '/api/geocode') {
    const q = (url.searchParams.get('q') || '').trim();
    if (q.length < 3 || q.length > 120) return fail(res, 400, 'Digite de 3 a 120 caracteres.');
    // ~1 km de precisão basta para ordenar, e a posição exata não sai para o serviço de busca
    const at = parseCoords(url.searchParams.get('at'))?.map((n) => +n.toFixed(2)) || region.center;
    const asked = url.searchParams.has('asked');
    const r = await cache.get(`geo:${region.id}:${at}:${q.toLowerCase()}`, config.ttl.geocode, () => geocode(region, q, at, asked));
    if (!r.data) return fail(res, 502, asked ? 'A busca de endereços não respondeu. Tente de novo ou escolha no mapa.' : 'As sugestões ao digitar estão fora do ar. Termine de escrever e aperte Enter ou Buscar.', { detail: r.error });
    return json(res, 200, { results: r.data });
  }
  if (req.method === 'GET' && p === '/api/reverse') {
    const at = parseCoords(url.searchParams.get('at'));
    if (!at || !cityAt(at)) return fail(res, 400, 'Ponto fora da área atendida.');
    const key = `rev:${at.map((n) => n.toFixed(4)).join(',')}`;
    const r = await cache.get(key, config.ttl.geocode, () => reverse(region, at));
    return json(res, 200, { place: r.data || null });
  }
  if (req.method === 'GET' && p === '/api/poi') {
    const [x, y] = [url.searchParams.get('x'), url.searchParams.get('y')].map(Number);
    const n = 2 ** POI_Z, [w, s, e, no] = stateBbox;
    const lon = (x / n) * 360 - 180, lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
    if (![x, y].every(Number.isInteger) || lon < w - 0.1 || lon > e || lat < s || lat > no + 0.1) return fail(res, 400, 'Área fora do estado de São Paulo.');
    const r = await cache.get(`poi:${x}:${y}`, config.ttl.geocode, () => getPois(x, y));
    return r.data ? json(res, 200, { places: r.data }) : fail(res, 502, 'Os comércios não responderam agora.', { detail: r.error });
  }
  if (req.method === 'GET' && p === '/api/route') {
    const from = parseCoords(url.searchParams.get('from'));
    const to = parseCoords(url.searchParams.get('to'));
    const mode = url.searchParams.get('mode') === 'pedestrian' ? 'pedestrian' : 'auto';
    const period = url.searchParams.get('period') || 'agora';
    if (!from || !to) return fail(res, 400, 'Origem e destino precisam ser coordenadas "lon,lat".');
    if (!PERIODS[period]) return fail(res, 400, 'Período inválido.');
    const ends = [cityAt(from), cityAt(to)];
    if (ends.includes(null)) return fail(res, 400, 'Origem e destino precisam ficar no estado de São Paulo.');
    const apart = Math.round(haversine(from, to) / 1000);
    if (mode === 'pedestrian' && apart > 50) return fail(res, 400, `São ${apart} km em linha reta, longe demais para ir a pé.`);
    const nowLocal = nowLocalIn(state.timezone);
    const live = period === 'agora';
    const cityIds = [...new Set(ends)];
    const [conds, stateGrid, raw, ...grids] = await Promise.all([
      Promise.all(cityIds.map((id) => conditions(getRegion(id), period))),
      loadStateGrid(),
      loadStateGauges(),
      ...cityIds.map((id) => loadGrid(getRegion(id))),
    ]);
    const grid = [...grids.flatMap((g) => g.data || []), ...(stateGrid.data || [])];
    const stations = raw.data ? gaugesFor(raw.data, state).stations.filter((s) => s.online && s.coords) : [];
    // cidades no meio do caminho: pontos no retângulo entre as pontas, com folga
    const pad = 0.05 + Math.max(Math.abs(from[0] - to[0]), Math.abs(from[1] - to[1])) * 0.25;
    const box = [Math.min(from[0], to[0]) - pad, Math.min(from[1], to[1]) - pad, Math.max(from[0], to[0]) + pad, Math.max(from[1], to[1]) + pad];
    const reports = store.list();
    const local = [...conds.flatMap((c) => c.hazards.filter((h) => h.kind !== 'relato')), ...midwayHazards(pointsIn(box, cityIds), grid, stations, reports, period, nowLocal)];
    const hazards = [...local, ...reportHazards(reports, local)].filter((h) => h.status !== 'normal');
    const starts = live ? [nowLocal] : periodWindow(grid[0]?.hours || [], period, nowLocal).hours.map((h) => h.time);
    const start = starts[0] || nowLocal;
    const ctx = { grid, gauges: stations, start, live };
    const key = `route:${from}:${to}:${mode}:${start.slice(0, 13)}:${period}:${hazards.map((h) => h.id + h.status).join('|')}`;
    const r = await cache.get(key, config.ttl.route, async () => {
      const weigh = (x) => (live ? exposure(x, ctx) : worstExposure(x, ctx, starts));
      const finish = ({ primary, alternative, routes, ...plan }) => { // eslint-disable-line no-unused-vars
        const list = labelRoutes(routes.map(({ r: x, via }) => ({ via, ...describe(x, local) })));
        const quiet = new Set(list.flatMap((x) => x.known));
        return { ...plan, why: [...plan.why, ...tradeOff(list)], routes: list, quiet: local.filter((h) => h.status === 'normal' && quiet.has(h.id)) };
      };
      const plan = await planRoute({ from, to, mode, hazards, weigh, compare: true, points: local });
      await nameHighways(plan.routes);
      const best = plan.outcome === 'desvio' ? plan.alternative : plan.primary;
      return { ...finish(plan), departures: live ? departures(best, ctx) : null };
    });
    if (!r.data) return fail(res, 502, 'O serviço de rotas não respondeu. Tente de novo em instantes.', { detail: r.error });
    const { quiet, ...data } = r.data;
    return json(res, 200, { ...data, hazards: [...hazards, ...quiet], period, computedAt: new Date(r.fetchedAt).toISOString() });
  }
  if (req.method === 'POST' && p === '/api/reports') {
    const device = String(req.headers['x-device-id'] || '').slice(0, 64);
    if (!/^[\w-]{8,64}$/.test(device)) return fail(res, 400, 'Identificador do dispositivo ausente.');
    const ip = clientIp(req);
    const clean = validateReport(await readBody(req), { name: 'estado de São Paulo', bbox: stateBbox });
    const cityId = cityAt([clean.lon, clean.lat]);
    if (!cityId) return fail(res, 400, 'O ponto está fora do estado de São Paulo.');
    // daqui até o hit() não pode haver await: envios ao mesmo tempo passariam juntos pelo limite
    for (const [lim, key] of [[byDevice, device], [byIp, ip]]) {
      const ok = lim.check(key);
      if (!ok.ok) return fail(res, 429, `Você já enviou relatos recentes. Tente de novo em ${Math.ceil(ok.retryAfterS / 60)} min.`, { retryAfterS: ok.retryAfterS });
    }
    byDevice.hit(device);
    byIp.hit(ip);
    const report = store.add(clean, cityId, device);
    broadcast(cityId, { type: 'report:new', report });
    return json(res, 201, { report });
  }
  if (req.method === 'POST' && p === '/api/reports/vote') {
    const device = String(req.headers['x-device-id'] || '').slice(0, 64);
    if (!/^[\w-]{8,64}$/.test(device)) return fail(res, 400, 'Identificador do dispositivo ausente.');
    const body = await readBody(req);
    if (typeof body?.id !== 'string' || typeof body.still !== 'boolean') return fail(res, 400, 'Voto inválido.');
    const ip = clientIp(req), ok = votesByIp.check(ip);
    if (!ok.ok) return fail(res, 429, `Muitos votos seguidos. Tente de novo em ${Math.ceil(ok.retryAfterS / 60)} min.`, { retryAfterS: ok.retryAfterS });
    votesByIp.hit(ip);
    const v = store.vote(body.id, device, body.still, voterOf(ip));
    if (!v) return fail(res, 404, 'Esse relato já saiu do mapa.');
    broadcast(v.report.region, v.removed ? { type: 'report:expired', ids: [v.report.id] } : { type: 'report:new', report: v.report });
    return json(res, 200, v);
  }
  if (req.method === 'GET' && p === '/api/health') {
    return json(res, 200, { ok: true, clients: clients.size, uptimeS: Math.round(process.uptime()) });
  }
  if (p.startsWith('/api/')) return fail(res, 404, 'Rota não encontrada.');
  if (serveDist && req.method === 'GET') return serveStatic(req, res, p);
  return fail(res, 404, 'Em desenvolvimento, abra o front em http://localhost:5173');
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((e) => {
    if (e instanceof ValidationError) return fail(res, e.status, e.message);
    console.error('[erro]', req.method, req.url, e);
    if (!res.headersSent) fail(res, 500, 'Erro interno. Veja o terminal do servidor.');
  });
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 });
wss.on('connection', (ws, req) => {
  const url = new URL(req.url, 'http://localhost');
  ws.region = getRegion(url.searchParams.get('region'))?.id || defaultRegion;
  ws.isAlive = true;
  clients.add(ws);
  ws.send(JSON.stringify({ type: 'hello', reports: store.list(ws.region), serverTime: new Date().toISOString() }));
  // quem chega recebe todas as medições; depois, só o que mudar
  if (snap) ws.send(liveMessage([...snap.values()], true));
  pollLive().catch((e) => console.warn('[chuva] ao vivo:', e.message));
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', () => {}); // canal só de saída; relatos entram via POST validado
  ws.on('close', () => clients.delete(ws));
  // aba fechada ou recarregada no meio de um envio: só registra, não derruba nada
  ws.on('error', () => { clients.delete(ws); });
});

// heartbeat + expiração de relatos + atualização periódica das fontes
setInterval(() => {
  for (const ws of clients) {
    if (!ws.isAlive) { ws.terminate(); clients.delete(ws); continue; }
    ws.isAlive = false;
    ws.ping();
  }
  const gone = store.sweep();
  if (gone.length) for (const id of watched()) broadcast(id, { type: 'report:expired', ids: gone });
}, 30_000).unref();

setInterval(() => { pollLive().catch((e) => console.warn('[chuva] ao vivo:', e.message)); }, config.liveEveryMs).unref();

setInterval(async () => {
  for (const region of watched().map(getRegion)) {
    await loadSources(region).catch(() => {});
    broadcast(region.id, { type: 'conditions:changed', at: new Date().toISOString() });
  }
}, config.refreshEveryMs).unref();

/** Grava no banco a previsão e a chuva medida da cidade padrão e das que alguém está olhando. */
async function record() {
  const plain = (s) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  for (const region of [...new Set([defaultRegion, ...watched()])].map(getRegion)) {
    const { forecast, gauges } = await loadSources(region);
    db.saveForecast(region.id, forecast.data?.zones);
    db.saveReadings(region.id, (gauges.data?.stations || []).filter((s) => plain(s.city || '') === plain(region.name)));
  }
}
const keepRecord = () => record().catch((e) => console.warn('[chuva] histórico:', e.message));
setInterval(keepRecord, config.recordEveryMs).unref();

server.listen(config.port, () => {
  console.log(`[chuva] API em http://localhost:${config.port}${serveDist ? '  (servindo dist/)' : ''}`);
  if (config.offline) return;
  keepRecord();
  keepNewsFresh(() => { for (const id of watched()) broadcast(id, { type: 'conditions:changed', at: new Date().toISOString() }); });
  loadSources(getRegion(defaultRegion)).then((s) => {
    for (const [k, v] of Object.entries(s)) console.log(`[chuva] ${defaultRegion}/${k}: ${v.error ? 'FALHOU ' + v.error : 'ok'}`);
  });
});
