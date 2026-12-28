import { createHmac } from 'node:crypto';
import { conditions, zones } from './conditions.js';
import { config } from './config.js';
import { haversine } from './lib/geo.js';
import { PERIODS } from './lib/periods.js';
import { broadcast, clients } from './live.js';
import { cityAt, cityList, defaultRegion, getRegion, publicRegion, stateBbox } from './regions/index.js';
import { createRateLimiter, validateReport } from './reports.js';
import { fail, json, networkOf, parseCoords, readBody } from './respond.js';
import { geocode, reverse } from './sources/geocode.js';
import { POI_Z, getPois } from './sources/poi.js';
import { fromNow, getWeather } from './sources/weather.js';
import { wakeUp } from './lib/wake.js';
import { cache, db, reports } from './store.js';
import { planTrip } from './trip.js';

const byDevice = createRateLimiter({ max: config.reports.maxPerDevice, windowMs: config.reports.windowMs, minIntervalMs: config.reports.minIntervalMs });
const byIp = createRateLimiter({ max: config.reports.maxPerIp, windowMs: config.reports.windowMs });
const votesByIp = createRateLimiter({ max: config.reports.maxVotesPerIp, windowMs: config.reports.windowMs });
// o aparelho inventa o próprio id, então o voto conta por rede. Só o resumo com chave vai para o banco, nunca o IP.
// shortcut: atrás de um proxy todos parecem a mesma rede; ao publicar, ler o IP que o proxy informar
const voterOf = (ip) => createHmac('sha256', db.secret()).update(ip).digest('hex').slice(0, 16);

/** Aplica o limite; devolve false se já respondeu 429. */
const allow = (res, message, pairs) => {
  for (const [lim, key] of pairs) {
    const ok = lim.check(key);
    if (!ok.ok) { fail(res, 429, `${message} Tente de novo em ${Math.ceil(ok.retryAfterS / 60)} min.`, { retryAfterS: ok.retryAfterS }); return false; }
  }
  for (const [lim, key] of pairs) lim.hit(key);
  return true;
};
const clientIp = (req) => networkOf(req.socket.remoteAddress || 'desconhecido');
const deviceOf = (req) => { const d = String(req.headers['x-device-id'] || '').slice(0, 64); return /^[\w-]{8,64}$/.test(d) ? d : null; };
/** Período da consulta ("agora" se não vier), ou null se não existe. */
const periodOf = (q) => { const id = q.get('period') || 'agora'; return Object.hasOwn(PERIODS, id) ? id : null; };
const badPeriod = (res) => fail(res, 400, `Período inválido. Use ${Object.keys(PERIODS).join(', ')}.`);

/** Origem, destino e modo de uma rota; responde o erro e devolve null se algo não serve. */
function endsOf(q, res) {
  const from = parseCoords(q.get('from')), to = parseCoords(q.get('to'));
  const mode = q.get('mode') === 'pedestrian' ? 'pedestrian' : 'auto';
  if (!from || !to) return fail(res, 400, 'Origem e destino precisam ser coordenadas "lon,lat".');
  if (!cityAt(from) || !cityAt(to)) return fail(res, 400, 'Origem e destino precisam ficar no estado de São Paulo.');
  const apart = Math.round(haversine(from, to) / 1000);
  if (mode === 'pedestrian' && apart > 50) return fail(res, 400, `São ${apart} km em linha reta, longe demais para ir a pé.`);
  return { from, to, mode };
}
const NO_ROUTE = 'O serviço de rotas não respondeu. Tente de novo em instantes.';

/** Uma função por rota. `q` são os parâmetros da URL e `region` a cidade pedida (ou a padrão). */
const ROUTES = {
  'GET /api/regions': ({ res }) => json(res, 200, { cities: cityList, default: defaultRegion, periods: PERIODS }),

  'GET /api/region': ({ res, q, region }) => {
    if (!q.has('at')) return json(res, 200, { region: publicRegion(region) });
    const at = parseCoords(q.get('at'));
    const id = at && cityAt(at);
    if (!id) return fail(res, 404, 'Esse ponto está fora do estado de São Paulo.');
    return json(res, 200, { region: publicRegion(getRegion(id)) });
  },

  'GET /api/conditions': async ({ res, q, region }) => {
    const period = periodOf(q);
    if (!period) return badPeriod(res);
    const at = parseCoords(q.get('at'));
    const spot = at && cityAt(at) === region.id ? at : region.center;
    // ~1 km basta para o tempo, e a posição exata não sai para o Open-Meteo
    const near = spot.map((n) => +n.toFixed(2));
    const [c, w] = await Promise.all([conditions(region, period, spot), cache.get(`forecast:tempo:${near}`, config.ttl.forecast, () => getWeather(near, region.timezone))]);
    return json(res, 200, { ...c, now: w.data && fromNow(w.data, c.nowLocal), hazards: c.hazards.map((h) => ({ ...h, poly: undefined })) }); // os contornos já vão em /api/region
  },

  'GET /api/zones': async ({ res, q }) => {
    const period = periodOf(q);
    if (!period) return badPeriod(res);
    const z = await zones(period);
    return z ? json(res, 200, z) : fail(res, 502, 'A previsão do estado não respondeu.');
  },

  'GET /api/history': ({ res, region }) => json(res, 200, { rows: db.history(region.id), totals: db.totals() }),

  'GET /api/geocode': async ({ res, q, region }) => {
    const text = (q.get('q') || '').trim();
    if (text.length < 3 || text.length > 120) return fail(res, 400, 'Digite de 3 a 120 caracteres.');
    // ~1 km de precisão basta para ordenar, e a posição exata não sai para o serviço de busca
    const at = parseCoords(q.get('at'))?.map((n) => +n.toFixed(2)) || region.center;
    const asked = q.has('asked');
    const r = await cache.get(`geo:${region.id}:${at}:${text.toLowerCase()}`, config.ttl.geocode, () => geocode(region, text, at, asked));
    if (!r.data) return fail(res, 502, asked ? 'A busca de endereços não respondeu. Tente de novo ou escolha no mapa.' : 'As sugestões ao digitar estão fora do ar. Termine de escrever e aperte Enter ou Buscar.', { detail: r.error });
    return json(res, 200, { results: r.data });
  },

  'GET /api/reverse': async ({ res, q, region }) => {
    const at = parseCoords(q.get('at'));
    if (!at || !cityAt(at)) return fail(res, 400, 'Ponto fora da área atendida.');
    const r = await cache.get(`rev:${at.map((n) => n.toFixed(4)).join(',')}`, config.ttl.geocode, () => reverse(region, at));
    return json(res, 200, { place: r.data || null });
  },

  'GET /api/poi': async ({ res, q }) => {
    const [x, y] = [q.get('x'), q.get('y')].map(Number);
    const n = 2 ** POI_Z, [w, s, e, no] = stateBbox;
    const lon = (x / n) * 360 - 180, lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
    if (![x, y].every(Number.isInteger) || lon < w - 0.1 || lon > e || lat < s || lat > no + 0.1) return fail(res, 400, 'Área fora do estado de São Paulo.');
    const r = await cache.get(`poi:${x}:${y}`, config.ttl.geocode, () => getPois(x, y));
    return r.data ? json(res, 200, { places: r.data }) : fail(res, 502, 'Os comércios não responderam agora.', { detail: r.error });
  },

  'GET /api/route': async ({ res, q }) => {
    const period = periodOf(q);
    if (!period) return badPeriod(res);
    const ends = endsOf(q, res);
    if (!ends) return;
    const trip = await planTrip({ ...ends, period });
    return trip.failed ? fail(res, 502, NO_ROUTE, { detail: trip.failed }) : json(res, 200, trip);
  },

  // o celular chama de madrugada, minutos antes do horário mais cedo. `in` = daqui a quantos minutos a pessoa sai
  'GET /api/alarm': async ({ res, q }) => {
    const inMin = Number(q.get('in') || 0);
    if (!Number.isInteger(inMin) || inMin < 0 || inMin > 180) return fail(res, 400, 'A saída precisa ser em até 180 minutos.');
    const ends = endsOf(q, res);
    if (!ends) return;
    const test = q.has('test');
    const trip = await planTrip({ ...ends, period: 'agora', inMin, fake: test });
    return trip.failed ? fail(res, 502, NO_ROUTE, { detail: trip.failed }) : json(res, 200, wakeUp(trip, test));
  },

  'POST /api/reports': async ({ req, res }) => {
    const device = deviceOf(req);
    if (!device) return fail(res, 400, 'Identificador do dispositivo ausente.');
    const clean = validateReport(await readBody(req), { name: 'estado de São Paulo', bbox: stateBbox });
    const cityId = cityAt([clean.lon, clean.lat]);
    if (!cityId) return fail(res, 400, 'O ponto está fora do estado de São Paulo.');
    if (!allow(res, 'Você já enviou relatos recentes.', [[byDevice, device], [byIp, clientIp(req)]])) return;
    const report = reports.add(clean, cityId, device);
    broadcast(cityId, { type: 'report:new', report });
    return json(res, 201, { report });
  },

  'POST /api/reports/vote': async ({ req, res }) => {
    const device = deviceOf(req), ip = clientIp(req);
    if (!device) return fail(res, 400, 'Identificador do dispositivo ausente.');
    const body = await readBody(req);
    if (typeof body?.id !== 'string' || typeof body.still !== 'boolean') return fail(res, 400, 'Voto inválido.');
    if (!allow(res, 'Muitos votos seguidos.', [[votesByIp, ip]])) return;
    const v = reports.vote(body.id, device, body.still, voterOf(ip));
    if (!v) return fail(res, 404, 'Esse relato já saiu do mapa.');
    broadcast(v.report.region, v.removed ? { type: 'report:expired', ids: [v.report.id] } : { type: 'report:new', report: v.report });
    return json(res, 200, v);
  },

  'GET /api/health': ({ res }) => json(res, 200, { ok: true, clients: clients.size, uptimeS: Math.round(process.uptime()) }),
};

/** Responde um pedido de /api. */
export async function handleApi(req, res, url) {
  const region = getRegion(url.searchParams.get('region') || defaultRegion);
  if (!region) return fail(res, 404, 'Região desconhecida.');
  const key = `${req.method} ${url.pathname}`;
  if (!Object.hasOwn(ROUTES, key)) return fail(res, 404, 'Rota não encontrada.');
  return ROUTES[key]({ req, res, region, q: url.searchParams });
}
