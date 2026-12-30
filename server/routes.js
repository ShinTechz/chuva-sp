import { createHmac } from 'node:crypto';
import { conditions, orDirect, zones } from './conditions.js';
import { config } from './config.js';
import { haversine } from './lib/geo.js';
import { PERIODS } from './lib/periods.js';
import { broadcast, clients } from './live.js';
import { cityAt, cityList, defaultRegion, getRegion, publicRegion, stateBbox } from './regions/index.js';
import { createRateLimiter, validateReport } from './reports.js';
import { appRelease, fail, json, networkOf, parseCoords, readBody } from './respond.js';
import { geocode, nameOf, photonUrls, reverse, reverseUrl } from './sources/geocode.js';
import { POI_Z, getPois } from './sources/poi.js';
import { backupWeather } from './sources/metNorway.js';
import { fromNow, getWeather, parseWeather, weatherUrl } from './sources/weather.js';
import { wakeUp } from './lib/wake.js';
import { cache, db, reports } from './store.js';
import { planTrip } from './trip.js';

const byDevice = createRateLimiter({ max: config.reports.maxPerDevice, windowMs: config.reports.windowMs, minIntervalMs: config.reports.minIntervalMs });
const byIp = createRateLimiter({ max: config.reports.maxPerIp, windowMs: config.reports.windowMs });
const directByIp = createRateLimiter({ max: 200, windowMs: config.reports.windowMs }); // folgado: operadora de celular põe muita gente no mesmo IP
const searchesByIp = createRateLimiter({ max: 600, windowMs: config.reports.windowMs });
const trafficByIp = createRateLimiter({ max: 60, windowMs: 24 * 3600_000 }); // a cota gratuita da TomTom é de todos: uma rede sozinha não gasta a do dia
const votesByIp = createRateLimiter({ max: config.reports.maxVotesPerIp, windowMs: config.reports.windowMs });
// o aparelho inventa o próprio id, então o voto conta por rede. Só o resumo com chave vai para o banco, nunca o IP.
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
// cf-connecting-ip: o Cloudflare do Render sobrescreve o que vier de fora; o x-forwarded-for poderia ser forjado
const clientIp = (req) => networkOf((config.trustProxy && req.headers['cf-connecting-ip']) || req.socket.remoteAddress || 'desconhecido');
const deviceOf = (req) => { const d = String(req.headers['x-device-id'] || '').slice(0, 64); return /^[\w-]{8,64}$/.test(d) ? d : null; };
/** Período da consulta ("agora" se não vier), ou null se não existe. */
const periodOf = (q) => { const id = q.get('period') || 'agora'; return Object.hasOwn(PERIODS, id) ? id : null; };
const badPeriod = (res) => fail(res, 400, `Período inválido. Use ${Object.keys(PERIODS).join(', ')}.`);

/** O que o aparelho buscou no Open-Meteo quando ele recusou o servidor, ou null se já respondeu 429. */
const foundBy = async (req, res) => (allow(res, 'Muitos pedidos seguidos.', [[directByIp, clientIp(req)]]) ? (await readBody(req, 1_500_000)) || {} : null);

async function sendConditions(res, q, region, period, found) {
  const at = parseCoords(q.get('at'));
  const spot = at && cityAt(at) === region.id ? at : region.center;
  // ~1 km basta para o tempo, e a posição exata não sai para o Open-Meteo
  const near = spot.map((n) => +n.toFixed(2));
  const [c, cached] = await Promise.all([conditions(region, period, spot, found), cache.get(`forecast:tempo:${near}`, config.ttl.forecast, () => getWeather(near, region.timezone))]);
  const own = orDirect(cached, found?.tempo, parseWeather), out = !own.data || own.stale;
  const w = (out && await backupWeather(near)) || own;
  const direct = { ...c.direct, ...(out && { tempo: weatherUrl(near, region.timezone) }) };
  return json(res, 200, { ...c, direct, now: w.data && fromNow(w.data, c.nowLocal), hazards: c.hazards.map((h) => ({ ...h, poly: undefined })) }); // os contornos já vão em /api/region
}

async function sendZones(res, period, found) {
  const z = await zones(period, found);
  return z.direct ? fail(res, 502, 'A previsão do estado não respondeu.', z) : json(res, 200, z);
}

/** O aparelho pediu trânsito e a rede dele não passou do limite. Se passou, a rota sai sem trânsito, em vez de dar erro. */
const wantsTraffic = (req, q) => {
  const ip = clientIp(req), ok = q.has('traffic') && trafficByIp.check(ip).ok;
  if (ok) trafficByIp.hit(ip);
  return ok;
};

async function sendRoute(req, res, q, found) {
  const period = periodOf(q);
  if (!period) return badPeriod(res);
  const ends = endsOf(q, res);
  return ends && answer(res, await planTrip({ ...ends, period, ask: q.has('direct'), found, traffic: wantsTraffic(req, q) }));
}

async function sendAlarm(req, res, q, found) {
  const inMin = Number(q.get('in') || 0);
  if (!Number.isInteger(inMin) || inMin < 0 || inMin > 1440) return fail(res, 400, 'O despertador precisa ser nas próximas 24 horas.');
  const by = Number(q.get('by') || 0);
  if (by && !(by > Date.now() && by < Date.now() + 48 * 3600_000)) return fail(res, 400, 'O horário de chegada precisa ser nas próximas 48 horas.');
  const planned = Number(q.get('base')) || 0;
  const ends = endsOf(q, res);
  const test = q.has('test');
  return ends && answer(res, await planTrip({ ...ends, period: 'agora', inMin, by, fake: test, wait: 2, ask: q.has('direct'), found, traffic: !test && wantsTraffic(req, q) }), (trip) => wakeUp(trip, { test, mode: ends.mode, planned }));
}

/** Origem, destino e modo de uma rota; responde o erro e devolve null se algo não serve. */
function endsOf(q, res) {
  const from = parseCoords(q.get('from')), to = parseCoords(q.get('to'));
  const mode = ['pedestrian', 'transit'].includes(q.get('mode')) ? q.get('mode') : 'auto';
  if (!from || !to) return fail(res, 400, 'Origem e destino precisam ser coordenadas "lon,lat".');
  if (!cityAt(from) || !cityAt(to)) return fail(res, 400, 'Origem e destino precisam ficar no estado de São Paulo.');
  const apart = Math.round(haversine(from, to) / 1000);
  if (mode === 'pedestrian' && apart > 50) return fail(res, 400, `São ${apart} km em linha reta, longe demais para ir a pé.`);
  return { from, to, mode };
}
/** Responde a rota calculada (ou o que `shape` fizer dela), ou o motivo de não haver uma. */
const answer = (res, trip, shape = (t) => t) => (trip.direct ? json(res, 200, trip)
  : trip.none ? fail(res, 404, 'Nenhuma linha com horário aberto faz esse trajeto nesse horário. Nem toda cidade publica os horários.')
  : trip.failed ? fail(res, 502, 'O serviço de rotas não respondeu. Tente de novo em instantes.', { detail: trip.failed }) : json(res, 200, shape(trip)));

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
    return sendConditions(res, q, region, period);
  },
  'POST /api/conditions': async ({ req, res, q, region }) => {
    const period = periodOf(q);
    if (!period) return badPeriod(res);
    const found = await foundBy(req, res);
    return found && sendConditions(res, q, region, period, found);
  },

  'GET /api/zones': async ({ res, q }) => {
    const period = periodOf(q);
    if (!period) return badPeriod(res);
    return sendZones(res, period);
  },
  'POST /api/zones': async ({ req, res, q }) => {
    const period = periodOf(q);
    if (!period) return badPeriod(res);
    const found = await foundBy(req, res);
    return found && sendZones(res, period, found);
  },

  'GET /api/history': ({ res, region }) => json(res, 200, { rows: db.history(region.id), totals: db.totals() }),

  'GET /api/geocode': async ({ req, res, q, region }) => {
    const text = (q.get('q') || '').trim();
    if (text.length < 3 || text.length > 120) return fail(res, 400, 'Digite de 3 a 120 caracteres.');
    // ~1 km de precisão basta para ordenar, e a posição exata não sai para o serviço de busca
    if (!allow(res, 'Muitas buscas seguidas.', [[searchesByIp, clientIp(req)]])) return;
    const at = parseCoords(q.get('at'))?.map((n) => +n.toFixed(2)) || region.center;
    const asked = q.has('asked');
    const r = await cache.get(`geo:${region.id}:${at}:${text.toLowerCase()}`, config.ttl.geocode, () => geocode(region, text, at, asked));
    if (!r.data) return fail(res, 502, asked ? 'A busca de endereços não respondeu. Tente de novo ou escolha no mapa.' : 'As sugestões ao digitar estão fora do ar. Termine de escrever e aperte Enter ou Buscar.', { detail: r.error, direct: photonUrls(text, at) });
    return json(res, 200, { results: r.data });
  },

  // o Photon recusa alguns servidores: aí o aparelho pergunta a ele (`direct`) e manda a resposta para ordenar aqui
  'POST /api/geocode': async ({ req, res, region }) => {
    if (!allow(res, 'Muitas buscas seguidas.', [[searchesByIp, clientIp(req)]])) return;
    const { q, at, found } = await readBody(req, 200_000);
    const coords = parseCoords(at) || region.center;
    if (typeof q !== 'string' || q.length < 3 || q.length > 120 || !Array.isArray(found) || found.length > 2) return fail(res, 400, 'Busca inválida.');
    const clean = found.map((r) => ({ features: (Array.isArray(r?.features) ? r.features : []).slice(0, 20).filter((f) => parseCoords(f?.geometry?.coordinates?.join?.(','))) }));
    return json(res, 200, { results: await geocode(region, q, coords, false, clean) });
  },

  'GET /api/reverse': async ({ res, q }) => {
    const at = parseCoords(q.get('at'));
    if (!at || !cityAt(at)) return fail(res, 400, 'Ponto fora da área atendida.');
    const r = await cache.get(`rev:${at.map((n) => n.toFixed(4)).join(',')}`, config.ttl.geocode, () => reverse(at));
    return r.error && !r.data ? fail(res, 502, 'O nome do lugar não respondeu.', { direct: [reverseUrl(at)] }) : json(res, 200, { place: r.data || null });
  },

  'POST /api/reverse': async ({ req, res }) => {
    const { found } = await readBody(req, 100_000);
    return json(res, 200, { place: nameOf({ features: (Array.isArray(found?.[0]?.features) ? found[0].features : []).filter((f) => f?.properties) }) });
  },

  'GET /api/poi': async ({ res, q }) => {
    const [x, y] = [q.get('x'), q.get('y')].map(Number);
    const n = 2 ** POI_Z, [w, s, e, no] = stateBbox;
    const lon = (x / n) * 360 - 180, lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
    if (![x, y].every(Number.isInteger) || lon < w - 0.1 || lon > e || lat < s || lat > no + 0.1) return fail(res, 400, 'Área fora do estado de São Paulo.');
    const r = await cache.get(`poi:${x}:${y}`, config.ttl.geocode, () => getPois(x, y));
    return r.data ? json(res, 200, { places: r.data }) : fail(res, 502, 'Os comércios não responderam agora.', { detail: r.error });
  },

  'GET /api/route': ({ req, res, q }) => sendRoute(req, res, q),
  'POST /api/route': async ({ req, res, q }) => { const found = await foundBy(req, res); return found && sendRoute(req, res, q, found); },

  // ao agendar e de madrugada. `in` = daqui a quantos minutos o despertador toca; vale a chuva dali até 2 horas depois.
  // `by` = quando a pessoa quer chegar (ms): de ônibus, escolhe os horários que chegam até lá
  'GET /api/alarm': ({ req, res, q }) => sendAlarm(req, res, q),
  'POST /api/alarm': async ({ req, res, q }) => { const found = await foundBy(req, res); return found && sendAlarm(req, res, q, found); },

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

  // o app Android pergunta ao abrir se existe versão mais nova
  'GET /api/app': async ({ res }) => json(res, 200, { release: await appRelease() }),

  'GET /api/health': ({ res }) => json(res, 200, { ok: true, clients: clients.size, uptimeS: Math.round(process.uptime()), repo: process.env.RENDER_GIT_REPO_SLUG, commit: process.env.RENDER_GIT_COMMIT?.slice(0, 7) }),
};

/** Responde um pedido de /api. */
export async function handleApi(req, res, url) {
  const region = getRegion(url.searchParams.get('region') || defaultRegion);
  if (!region) return fail(res, 404, 'Região desconhecida.');
  const key = `${req.method} ${url.pathname}`;
  if (!Object.hasOwn(ROUTES, key)) return fail(res, 404, 'Rota não encontrada.');
  return ROUTES[key]({ req, res, region, q: url.searchParams });
}
