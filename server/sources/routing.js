import { fetchJson, SourceError } from '../lib/http.js';
import { decodePolyline6, pointLineDistance, lineInPolygons, inPolygons, simplifyRing, circlePolygon, haversine } from '../lib/geo.js';
import { routeCost, dangerOf, isWet, reasonOf, RULE, explain, rainOf } from '../lib/zones.js';
import { cityAt, cityName, hasFloodData } from '../regions/index.js';
import { config } from '../config.js';
import { withTraffic } from './traffic.js';
import { transitTrips } from './transit.js';

/** Metros por rua ou rodovia, da maior para a menor. */
function roadsOf(trip) {
  const sum = {};
  for (const m of trip.legs.flatMap((l) => l.maneuvers)) { const n = m.street_names?.find((s) => /\s/.test(s)) || m.street_names?.[0]; if (n) sum[n] = (sum[n] || 0) + (m.length || 0) * 1000; }
  return Object.entries(sum).sort((a, b) => b[1] - a[1]);
}

/**
 * Passo a pé em km/h. O padrão do Valhalla (5,1) saía 11% mais curto que o Google Maps em Santos (6 trajetos de 0,5 a 4 km,
 * 28/12/2026); com 4,5 a soma deles bate.
 */
const WALK_KMH = 4.5;
const withPace = (body) => (body.costing === 'pedestrian' ? { ...body, costing_options: { pedestrian: { walking_speed: WALK_KMH, ...body.costing_options?.pedestrian } } } : body);

export async function valhalla(body) {
  const r = await fetchJson('Valhalla', `${config.routing.valhalla}/route`, {
    method: 'POST',
    body: JSON.stringify(withPace(body)),
    headers: { 'content-type': 'application/json' },
    timeoutMs: 15_000,
    retries: 1,
  });
  const trips = [r.trip, ...(r.alternates || []).map((a) => a.trip)].filter(Boolean);
  if (!trips.length) throw new SourceError('Valhalla', 'nenhuma rota encontrada');
  return trips.map((trip) => {
    const steps = [];
    let done = 0;
    const coords = trip.legs.flatMap((l, i) => {
      const c = decodePolyline6(l.shape);
      steps.push(...l.maneuvers.map((m) => ({ at: done + m.begin_shape_index, type: m.type, distanceM: Math.round((m.length || 0) * 1000), text: m.instruction })));
      done += c.length - 1;
      return i ? c.slice(1) : c;
    });
    return {
      coords,
      durationS: Math.round(trip.summary.time),
      distanceM: Math.round(trip.summary.length * 1000),
      roads: roadsOf(trip),
      steps,
    };
  });
}

/** Quais pontos de risco uma rota atravessa: pelo contorno oficial quando existe, senão pelo raio */
export function hazardsOnRoute(coords, hazards) {
  return hazards.filter((h) => (h.poly ? lineInPolygons(coords, h.poly) : pointLineDistance(h.coords, coords) <= h.radiusM)).map((h) => h.id);
}

/** O mesmo, contando só a parte na rua (o metrô não alaga com ela). */
const crossedBy = (r, hazards) => (r.streets ? [...new Set(r.streets.flatMap((c) => hazardsOnRoute(c, hazards)))] : hazardsOnRoute(r.coords, hazards));
/** Anota na rota o que ela cruza e a chuva do caminho. */
const measure = (r, { active, points, weigh }) => Object.assign(r, {
  hazards: crossedBy(r, active), exposure: weigh(r), quiet: crossedBy(r, points.filter((p) => p.status === 'normal')).length,
  places: crossedBy(r, points).length, gapM: gapsOf(r.coords).reduce((a, g) => a + g.distanceM, 0),
});

/** Cidades do caminho sem nenhum registro de alagamento, com os km em cada uma. */
export function gapsOf(coords) {
  const m = {};
  let part = 0;
  for (let i = 1; i < coords.length; i++) {
    part += haversine(coords[i - 1], coords[i]);
    if (part < 200 && i < coords.length - 1) continue;
    const id = cityAt(coords[i]);
    if (id && !hasFloodData(id)) m[id] = (m[id] || 0) + part;
    part = 0;
  }
  return Object.entries(m).filter(([, d]) => d >= 300).map(([id, d]) => ({ city: cityName(id), distanceM: Math.round(d) }));
}

/** O que a pessoa compara em cada rota. `points` = todos os lugares com registro, em alerta ou não. */
export function describe(r, points) {
  const [w, s, e, n] = r.coords.reduce(([a, b, c, d], [x, y]) => [Math.min(a, x), Math.min(b, y), Math.max(c, x), Math.max(d, y)], [180, 90, -180, -90]);
  const close = points.filter((p) => p.poly || (p.coords[0] > w - 0.01 && p.coords[0] < e + 0.01 && p.coords[1] > s - 0.01 && p.coords[1] < n + 0.01));
  return { coords: r.coords, durationS: r.durationS, ...(r.freeS && { freeS: r.freeS }), distanceM: r.distanceM, hazards: r.hazards, known: crossedBy(r, close), gaps: gapsOf(r.coords), rain: rainOf(r.exposure), steps: r.steps, ...(r.legs && { legs: r.legs, leaveAt: r.leaveAt, arriveAt: r.arriveAt }) };
}

/** Parte do caminho `a` que não passa por `b` (0 a 1). */
const apartFrom = (a, b) => { const step = Math.max(1, Math.floor(a.coords.length / 60)); const s = a.coords.filter((_, i) => i % step === 0); return s.filter((p) => pointLineDistance(p, b.coords) > 80).length / s.length; };

/** Até 3 caminhos de verdade diferentes, com a recomendada primeiro; a mais rápida nunca fica de fora. */
export function pickRoutes(best, all) {
  const out = [best];
  const fast = all.reduce((a, b) => (b.durationS < a.durationS ? b : a));
  for (const r of [fast, ...all.toSorted((a, b) => a.cost - b.cost)]) if (out.length < 3 && !out.includes(r) && ((r === fast && best.durationS - r.durationS >= 60) || out.every((o) => apartFrom(r, o) > 0.12))) out.push(r);
  const used = new Set();
  return out.map((r) => {
    // a maior rua ou rodovia que ainda não nomeou outra rota
    const via = r.roads?.find(([name]) => !used.has(name))?.[0] || null;
    used.add(via);
    return { r, via };
  });
}

/** Rota longa: o Valhalla chama a rodovia pela rua de acesso, então perguntamos o nome da via no meio do caminho. */
export async function nameHighways(routes) {
  const long = routes.filter(({ r }) => r.distanceM > 20_000);
  if (!long.length) return;
  const locations = long.map(({ r }) => { const [lon, lat] = r.coords[Math.floor(r.coords.length / 2)]; return { lon, lat }; });
  const found = await fetchJson('Valhalla', `${config.routing.valhalla}/locate`, { method: 'POST', body: JSON.stringify({ locations, costing: 'auto', verbose: true }), headers: { 'content-type': 'application/json' }, timeoutMs: 5000, retries: 0 }).catch(() => []);
  long.forEach((x, i) => {
    const name = found[i]?.edges?.[0]?.edge_info?.names?.find((n) => /\s/.test(n));
    if (name && !routes.some((o) => o !== x && o.via === name)) x.via = name;
  });
}

/** Nome de cada rota pelo que ela tem de melhor. O tempo manda; distância só vira nome se a diferença for real (5%). */
export function labelRoutes(list) {
  const fast = Math.min(...list.map((r) => r.durationS));
  const marks = (r) => r.known.length + r.hazards.length;
  const only = (r, k, gap) => list.every((o) => o === r || k(r) < k(o) * gap);
  return list.map((r, i) => {
    const quick = r.durationS - fast < 60;
    const label = i === 0 ? (quick && list.length > 1 ? 'Recomendada e mais rápida' : 'Recomendada')
      : quick && list[0].durationS - fast < 60 ? 'Mesmo tempo' : r.durationS === fast ? 'Mais rápida'
      : only(r, marks, 1) ? 'Menos registros de alagamento' : only(r, (x) => x.distanceM, 0.95) ? 'Menor distância' : 'Outra opção';
    return { ...r, label };
  });
}

/** O que a pessoa ganharia e perderia na rota com menos registros de alagamento. */
export function tradeOff([best, ...others]) {
  const o = others.filter((r) => r.hazards.length <= best.hazards.length && r.known.length < best.known.length && r.durationS - best.durationS >= 60).sort((a, b) => a.known.length - b.known.length)[0];
  if (!o) return [];
  const n = best.known.length - o.known.length;
  return [{ tone: 'cost', text: `${o.via ? `Por ${o.via}, você` : 'Em outra rota, você'} passa por ${n} ${n === 1 ? 'lugar' : 'lugares'} a menos com registro, mas leva ${Math.round(o.durationS / 60) - Math.round(best.durationS / 60)} min a mais.` }];
}

const near = (h, p) => haversine(h.coords, p) <= h.radiusM + 80 || (h.poly && inPolygons(p, h.poly));
const ringLength = (ring) => ring.slice(1).reduce((a, c, i) => a + haversine(ring[i], c), 0);
/** anéis que o Valhalla deve evitar para um ponto */
const ringsOf = (h) => (h.poly ? h.poly.map(([outer]) => outer) : [circlePolygon(h.coords, h.radiusM + 40, 10)]);

/** contorno com no máximo `max` vértices: aumenta a tolerância até caber */
const coarse = (ring, max) => {
  let r = ring;
  for (let tol = 10; r.length > max && tol < 2000; tol *= 1.6) r = simplifyRing(ring, tol);
  return r;
};

/**
 * Compara a rota mais rápida com as alternativas do Valhalla e, se ela cruza ponto ativo, com um desvio dele.
 * `weigh(rota)` mede a exposição ao tempo; vence a ordem de routeCost (lib/zones.js) entre as que não demoram demais.
 * Com chuva, também procura caminho sem os registros de alagamento da rota mais rápida.
 * `when` ({ start, by }): conta o trânsito dessa hora. Se ele faltar já na primeira consulta, todos os tempos ficam sem trânsito.
 */
export async function planRoute({ from, to, mode, hazards, weigh = () => null, compare = false, points = [], when = null }) {
  const costing = mode === 'pedestrian' ? 'pedestrian' : 'auto';
  const base = { locations: [{ lon: from[0], lat: from[1] }, { lon: to[0], lat: to[1] }], costing, units: 'kilometers', language: 'pt-BR' };
  const active = hazards.filter((h) => h.status === 'alagado' || h.status === 'risco');
  const byId = new Map(active.map((h) => [h.id, h]));
  // pontos na própria origem/destino não têm como ser evitados
  const atEnds = new Set(active.filter((h) => near(h, from) || near(h, to)).map((h) => h.id));
  const seen = (r) => measure(r, { active, points, weigh });
  const first = await valhalla({ ...base, alternates: 2 });
  const timed = when && mode !== 'pedestrian' ? await withTraffic(first, when) : null;
  const ask = !timed ? valhalla : async (body) => {
    const got = await withTraffic((await valhalla(body)).slice(0, 1), when);
    if (!got) throw new SourceError('TomTom', 'sem trânsito para comparar esta rota');
    return got;
  };
  const [primary, ...others] = (timed?.sort((a, b) => a.durationS - b.durationS) || first).map(seen);
  const wet = isWet(primary.exposure);
  const crossed = primary.hazards.filter((id) => !atEnds.has(id));
  let tried = null;
  if (crossed.length) {
    tried = await detour({ ask, base, primary, crossed, active, atEnds });
    const r = tried.route;
    if (r && !(r.durationS === primary.durationS && r.distanceM === primary.distanceM)) others.push(seen(r));
  }
  if (wet && primary.places) {
    const ends = new Set(points.filter((h) => near(h, from) || near(h, to)).map((h) => h.id));
    const known = hazardsOnRoute(primary.coords, points).filter((id) => !ends.has(id));
    const { route: r } = known.length ? await detour({ ask, base, primary, crossed: known, active: points, atEnds: ends }) : {};
    if (r && !(r.durationS === primary.durationS && r.distanceM === primary.distanceM)) others.push(seen(r));
  }
  const rank = () => { for (const r of [primary, ...others]) r.cost = routeCost(r, byId, wet); };
  rank();
  // o Valhalla nem sempre devolve alternativas: pede a mais curta e caminhos sem o meio da principal
  const mid = (f) => { const [lon, lat] = primary.coords[Math.floor(primary.coords.length * f)]; return { exclude_locations: [{ lon, lat }] }; };
  if (compare) for (const extra of [{ costing_options: { [costing]: { shortest: true } } }, mid(0.5), mid(0.3)]) {
    if (pickRoutes(primary, [primary, ...others]).length >= 3) break;
    const r = (await ask({ ...base, ...extra }).catch(() => []))[0];
    if (r && r.durationS <= Math.max(primary.durationS * 1.6, primary.durationS + 600)) { others.push(seen(r)); rank(); }
  }
  for (const r of others) r.extraS = r.durationS - primary.durationS;
  primary.fastest = others.every((r) => r.durationS >= primary.durationS);
  const limitS = Math.max(primary.durationS * config.routing.maxExtraRatio, config.routing.maxExtraMinutes * 60);
  const better = others.filter((r) => r.cost < primary.cost).sort((a, b) => a.cost - b.cost);
  // fugir de perigo de agora aceita desvio maior; menos registro só vale com desvio curto e sem trocar por cidade sem dados
  const safer = (r) => dangerOf(r, byId) < dangerOf(primary, byId);
  const alternative = better.find((r) => (safer(r) ? r.extraS <= limitS : r.extraS <= RULE.maxDetourS && r.gapM <= primary.gapM + 300));
  const done = (outcome, alt, note) => {
    const why = outcome === 'desvio' ? explain(alt, primary, byId, mode) : explain(primary, alt, byId, mode);
    const best = outcome === 'desvio' ? alt : primary;
    const routes = pickRoutes(best, [primary, ...others]);
    return { primary, alternative: alt, routes, reason: reasonOf(routes.map((x) => x.r), byId, wet), outcome, wet, traffic: !!timed, note, compared: 1 + others.length, why, ...(tried?.error ? { error: tried.error } : {}) };
  };
  if (alternative) return done('desvio', alternative);
  if (!crossed.length) {
    return primary.hazards.length
      ? done('ponta-em-risco', null, 'A origem ou o destino fica num lugar com registro de alagamento e chuva forte agora ou prevista. O resto do caminho está livre.')
      : done('livre', null);
  }
  const long = better.find(safer);
  if (long) return done('desvio-longo', long, `O desvio acrescenta ${Math.round(long.extraS / 60)} min, acima do razoável para este trajeto.`);
  return done('sem-desvio', null, tried?.note || 'Não há caminho que evite os pontos em alerta.');
}

/** Transporte público: não dá para pedir desvio, só escolher entre os trajetos que existem. Null se não há linha com horário aberto. */
export async function planTransit({ from, to, start, by, hazards, weigh, points }) {
  const byId = new Map(hazards.map((h) => [h.id, h]));
  const all = (await transitTrips(from, to, start, by)).map((r) => measure(r, { active: hazards, points, weigh }));
  if (!all.length) return null;
  const fast = all.reduce((a, b) => (b.durationS < a.durationS ? b : a));
  const wet = isWet(fast.exposure);
  for (const r of all) r.cost = routeCost(r, byId, wet);
  // mesma régua do carro: menos registro só vale até o desvio máximo
  const best = all.filter((r) => dangerOf(r, byId) < dangerOf(fast, byId) || r.durationS - fast.durationS <= RULE.maxDetourS).reduce((a, b) => (b.cost < a.cost ? b : a));
  const routes = pickRoutes(best, all);
  return { primary: best, alternative: null, routes, reason: reasonOf(routes.map((x) => x.r), byId, wet), outcome: 'livre', wet, compared: all.length, why: explain(best, best === fast ? null : fast, byId, 'transit') };
}

/** Pede ao Valhalla um caminho que evite os pontos cruzados e os ativos próximos do trajeto (para não cair em outro). */
async function detour({ ask, base, primary, crossed, active, atEnds }) {
  const cand = active
    // nunca exclui a área onde a pessoa está saindo ou chegando
    .filter((h) => !atEnds.has(h.id))
    .flatMap((h) => ringsOf(h).map((ring) => ({
      ring,
      d: h.poly ? Math.min(...ring.map((v) => pointLineDistance(v, primary.coords))) : pointLineDistance(h.coords, primary.coords),
      crossed: crossed.includes(h.id) && (!h.poly || lineInPolygons(primary.coords, [[ring]])),
    })))
    .filter((x) => x.crossed || x.d <= 1500)
    .sort((x, y) => Number(y.crossed) - Number(x.crossed) || x.d - y.d);
  // limites do servidor público somando todos os polígonos: ~10 km de perímetro e 100 vértices
  const pick = (items) => {
    const res = [];
    let perimeter = 0, vertices = 0;
    for (const x of items) {
      const ring = coarse(x.ring, x.crossed ? 24 : 11);
      const len = ringLength(ring);
      if (perimeter + len > config.routing.maxExcludePerimeterM || vertices + ring.length > config.routing.maxExcludeVertices) continue;
      perimeter += len; vertices += ring.length;
      res.push(ring);
    }
    return res;
  };
  const all = pick(cand), only = pick(cand.filter((x) => x.crossed));
  if (!only.length) return { route: null, note: 'A área de risco é grande demais para contornar neste trajeto.' };
  const isNoPath = (e) => e.status === 400 && /"error_code":44[23]|No path/i.test(e.body || '');
  try {
    try {
      return { route: (await ask({ ...base, exclude_polygons: all }))[0] };
    } catch (e) {
      // sem caminho evitando tudo: tenta evitar só os pontos que a rota principal cruza
      if (!isNoPath(e) || only.length === all.length) throw e;
      return { route: (await ask({ ...base, exclude_polygons: only }))[0] };
    }
  } catch (e) {
    return { route: null, note: isNoPath(e) ? 'Não há caminho que evite os pontos em alerta.' : 'O serviço de rotas não conseguiu calcular o desvio agora.', error: `${e.message} ${e.body || ''}`.trim() };
  }
}
