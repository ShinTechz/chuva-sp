import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, extname, normalize } from 'node:path';
import { WebSocketServer } from 'ws';
import { config } from './config.js';
import { createCache } from './lib/cache.js';
import { regions, getRegion, defaultRegion, publicRegion } from './regions/index.js';
import { getForecast, getTide } from './sources/openMeteo.js';
import { getGauges } from './sources/cemaden.js';
import { inBbox } from './lib/geo.js';
import { getRainGrid, summarizeGrid } from './sources/rainGrid.js';
import { geocode, reverse } from './sources/geocode.js';
import { planRoute } from './sources/routing.js';
import { gaugeSeries } from './lib/series.js';
import { buildHazards, nowLocalIn, periodWindow, PERIODS } from './lib/risk.js';
import { outlookHours, buildAnswer } from './lib/outlook.js';
import { bestDeparture, whyRoute } from './lib/departure.js';
import { createReportStore, createRateLimiter, validateReport, ValidationError } from './reports.js';

const here = dirname(fileURLToPath(import.meta.url));
const DIST = join(here, '..', 'dist');
const serveDist = process.argv.includes('--serve-dist');

const cache = createCache();
const store = createReportStore({ file: join(here, 'data', 'reports.json'), ttlMs: config.reports.ttlMs });
const byDevice = createRateLimiter({ max: config.reports.maxPerDevice, windowMs: config.reports.windowMs, minIntervalMs: config.reports.minIntervalMs });
const votesByIp = createRateLimiter({ max: config.reports.maxVotesPerIp, windowMs: config.reports.windowMs });
const byIp = createRateLimiter({ max: config.reports.maxPerIp, windowMs: config.reports.windowMs });

// ---------- dados ----------
const meta = (name, url, r, extra = {}) => ({ name, url, fetchedAt: r.fetchedAt ? new Date(r.fetchedAt).toISOString() : null, stale: r.stale, error: r.error, ...extra });

async function loadSources(region) {
  const [forecast, tide, gauges, grid] = await Promise.all([
    cache.get(`forecast:${region.id}`, config.ttl.forecast, () => getForecast(region)),
    cache.get(`tide:${region.id}`, config.ttl.tide, () => getTide(region)),
    cache.get(`gauges:${region.id}`, config.ttl.gauges, () => getGauges(region)),
    cache.get(`grid:${region.id}`, config.ttl.rainGrid, () => getRainGrid(region)),
  ]);
  return { forecast, tide, gauges, grid };
}

/** Tempo agora (temperatura e vento) na zona da orla, ou na primeira zona com dado. */
function weatherNow(region, forecast) {
  const zones = forecast?.zones || {};
  const z = zones.orla?.current?.temperature != null ? zones.orla : Object.values(zones).find((x) => x.current?.temperature != null);
  if (!z) return null;
  const c = z.current;
  return { time: c.time, temperature: c.temperature, feels: c.feels, windKmh: c.windKmh, windDir: c.windDir, gustKmh: c.gustKmh, precipitation: c.precipitation };
}

async function conditions(region, periodId) {
  const { forecast, tide, gauges, grid } = await loadSources(region);
  const nowLocal = nowLocalIn(region.timezone);
  const reports = store.list(region.id);
  const hazards = buildHazards({ region, forecast: forecast.data, tide: tide.data, gauges: gauges.data, reports, periodId, nowLocal });
  // janela do período por zona, já recortada (o front não repete a regra)
  const windows = {};
  for (const [zid, z] of Object.entries(forecast.data?.zones || {})) windows[zid] = periodWindow(z.hours, periodId, nowLocal);
  const anyWindow = Object.values(windows)[0];
  const next = outlookHours(forecast.data, nowLocal);
  const rainGrid = grid.data && anyWindow ? summarizeGrid(grid.data, anyWindow.hours.map((h) => h.time)) : null;
  return {
    region: region.id,
    period: periodId,
    nowLocal,
    generatedAt: new Date().toISOString(),
    forecast: forecast.data ? { modelNote: forecast.data.modelNote, current: Object.fromEntries(Object.entries(forecast.data.zones).map(([k, z]) => [k, z.current])) } : null,
    outlook: { answer: buildAnswer(next), hours: next },
    windows,
    rainGrid,
    tide: tide.data,
    weather: weatherNow(region, forecast.data),
    gauges: gauges.data ? { ...gauges.data, stations: gauges.data.stations.map((s) => (s.online ? { ...s, series: gaugeSeries(s, grid.data, nowLocal) } : s)) } : null,
    hazards,
    reports,
    sources: [
      meta('Open-Meteo (previsão por hora)', 'https://open-meteo.com/', forecast, { kind: 'previsao' }),
      meta('Open-Meteo Marine (nível do mar)', 'https://open-meteo.com/en/docs/marine-weather-api', tide, { kind: 'previsao' }),
      meta('Open-Meteo (grade de chuva no mapa)', 'https://open-meteo.com/', grid, { kind: 'previsao' }),
      meta('CEMADEN (pluviômetros)', 'https://mapainterativo.cemaden.gov.br/', gauges, { kind: 'medido' }),
      { name: 'Pontos históricos de alagamento', url: null, fetchedAt: null, stale: false, error: null, kind: 'historico', note: 'Curadoria de notícias e decreto municipal; ver evidências em cada ponto.' },
    ],
  };
}

// ---------- WebSocket ----------
const clients = new Set();
function broadcast(regionId, msg) {
  const data = JSON.stringify(msg);
  for (const ws of clients) if (ws.region === regionId && ws.readyState === 1) ws.send(data);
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

const deviceOf = (req) => {
  const id = String(req.headers['x-device-id'] || '');
  if (!/^[\w-]{8,64}$/.test(id) || id === '__proto__') throw new ValidationError('Identificador do dispositivo ausente.');
  return id;
};

const parseCoords = (s) => {
  const m = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(String(s || ''));
  if (!m) return null;
  const lon = Number(m[1]), lat = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? [lon, lat] : null;
};
// Atrás do proxy da hospedagem o socket é sempre o do proxy; o IP real vem no x-forwarded-for.
// Só vale com TRUST_PROXY=1: sem proxy na frente, o cabeçalho pode ser forjado.
const clientIp = (req) => {
  const forwarded = config.trustProxy && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || req.socket.remoteAddress || 'desconhecido';
};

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
    return json(res, 200, { regions: Object.values(regions).map(publicRegion), default: defaultRegion, periods: PERIODS });
  }
  if (req.method === 'GET' && p === '/api/conditions') {
    const period = url.searchParams.get('period') || 'agora';
    if (!PERIODS[period]) return fail(res, 400, 'Período inválido. Use agora, manha, tarde ou noite.');
    return json(res, 200, await conditions(region, period));
  }
  if (req.method === 'GET' && p === '/api/geocode') {
    const q = (url.searchParams.get('q') || '').trim();
    if (q.length < 3 || q.length > 120) return fail(res, 400, 'Digite de 3 a 120 caracteres.');
    const r = await cache.get(`geo:${region.id}:${q.toLowerCase()}`, config.ttl.geocode, () => geocode(region, q));
    if (!r.data) return fail(res, 502, 'A busca de endereços não respondeu. Tente de novo ou clique no mapa.', { detail: r.error });
    return json(res, 200, { results: r.data });
  }
  if (req.method === 'GET' && p === '/api/reverse') {
    const at = parseCoords(url.searchParams.get('at'));
    if (!at || !inBbox(at, region.bbox)) return fail(res, 400, 'Ponto fora da área atendida.');
    const key = `rev:${at.map((n) => n.toFixed(4)).join(',')}`;
    const r = await cache.get(key, config.ttl.geocode, () => reverse(region, at));
    if (r.error && !r.data) return fail(res, 502, 'A busca de endereços não respondeu.', { detail: r.error });
    return json(res, 200, { place: r.data || null });
  }
  if (req.method === 'GET' && p === '/api/route') {
    const from = parseCoords(url.searchParams.get('from'));
    const to = parseCoords(url.searchParams.get('to'));
    const mode = url.searchParams.get('mode') === 'pedestrian' ? 'pedestrian' : 'auto';
    const period = url.searchParams.get('period') || 'agora';
    if (!from || !to) return fail(res, 400, 'Origem e destino precisam ser coordenadas "lon,lat".');
    if (!PERIODS[period]) return fail(res, 400, 'Período inválido.');
    const c = await conditions(region, period);
    const key = `route:${region.id}:${from}:${to}:${mode}:${c.hazards.map((h) => h.id + h.status).join('|')}`;
    const r = await cache.get(key, config.ttl.route, () => planRoute({ from, to, mode, hazards: c.hazards }));
    if (!r.data) return fail(res, 502, 'O serviço de rotas não respondeu. Tente de novo em instantes.', { detail: r.error });
    const grid = (await cache.get(`grid:${region.id}`, config.ttl.rainGrid, () => getRainGrid(region))).data;
    const start = period === 'agora' ? c.nowLocal : Object.values(c.windows)[0]?.hours[0]?.time;
    const recommended = r.data.outcome === 'desvio' ? r.data.alternative : r.data.primary;
    const departure = grid && start ? bestDeparture(recommended, grid, start < c.nowLocal ? c.nowLocal : start, mode) : null;
    return json(res, 200, { ...r.data, why: whyRoute(r.data, c.hazards), departure, period, computedAt: new Date(r.fetchedAt).toISOString() });
  }
  if (req.method === 'POST' && p === '/api/reports') {
    const device = deviceOf(req);
    const ip = clientIp(req);
    for (const [lim, key] of [[byDevice, device], [byIp, ip]]) {
      const ok = lim.check(key);
      if (!ok.ok) return fail(res, 429, `Você já enviou relatos recentes. Tente de novo em ${Math.ceil(ok.retryAfterS / 60)} min.`, { retryAfterS: ok.retryAfterS }, );
    }
    const clean = validateReport(await readBody(req), region);
    byDevice.hit(device);
    byIp.hit(ip);
    const report = store.add(clean, region.id, device);
    broadcast(region.id, { type: 'report:new', report });
    return json(res, 201, { report });
  }
  const voted = /^\/api\/reports\/([\w-]{36})\/vote$/.exec(p);
  if (req.method === 'POST' && voted) {
    const device = deviceOf(req);
    const ip = clientIp(req);
    const ok = votesByIp.check(ip);
    if (!ok.ok) return fail(res, 429, `Muitos votos seguidos. Tente de novo em ${Math.ceil(ok.retryAfterS / 60)} min.`);
    const { still } = await readBody(req);
    if (typeof still !== 'boolean') return fail(res, 400, 'Informe se ainda está assim.');
    const r = store.vote(voted[1], region.id, device, still);
    if (!r) return fail(res, 404, 'Este relato já saiu do mapa.');
    votesByIp.hit(ip);
    broadcast(region.id, r.removed ? { type: 'report:expired', ids: [voted[1]] } : { type: 'report:update', report: r.report });
    return json(res, 200, r);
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
  if (gone.length) for (const id of Object.keys(regions)) broadcast(id, { type: 'report:expired', ids: gone });
}, 30_000).unref();

setInterval(async () => {
  for (const region of Object.values(regions)) {
    await loadSources(region).catch(() => {});
    broadcast(region.id, { type: 'conditions:changed', at: new Date().toISOString() });
  }
}, config.refreshEveryMs).unref();

server.listen(config.port, () => {
  console.log(`[chuva] API em http://localhost:${config.port}${serveDist ? '  (servindo dist/)' : ''}`);
  for (const r of Object.values(regions)) loadSources(r).then((s) => {
    for (const [k, v] of Object.entries(s)) console.log(`[chuva] ${r.id}/${k}: ${v.error ? 'FALHOU ' + v.error : 'ok'}`);
  });
});
