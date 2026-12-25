import { fetchJson, SourceError } from '../lib/http.js';
import { decodePolyline6, pointLineDistance, circlePolygon, haversine } from '../lib/geo.js';
import { config } from '../config.js';

async function valhalla(body) {
  const r = await fetchJson('Valhalla', `${config.routing.valhalla}/route`, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
    timeoutMs: 15_000,
    retries: 1,
  });
  const trips = [r.trip, ...(r.alternates || []).map((a) => a.trip)].filter(Boolean);
  if (!trips.length) throw new SourceError('Valhalla', 'nenhuma rota encontrada');
  return trips.map((trip) => {
    const coords = trip.legs.flatMap((l, i) => {
      const c = decodePolyline6(l.shape);
      return i ? c.slice(1) : c;
    });
    return {
      coords,
      durationS: Math.round(trip.summary.time),
      distanceM: Math.round(trip.summary.length * 1000),
      steps: trip.legs.flatMap((l) => l.maneuvers.map((m) => ({ text: m.instruction, distanceM: Math.round(m.length * 1000) }))).slice(0, 60),
    };
  });
}

/** Quais pontos de risco uma rota atravessa */
export function hazardsOnRoute(coords, hazards) {
  return hazards.filter((h) => pointLineDistance(h.coords, coords) <= h.radiusM).map((h) => h.id);
}

/**
 * Rota principal (mais rápida) + alternativa que evita pontos alagados/em risco,
 * aceita só se o desvio for razoável (config.routing).
 */
export async function planRoute({ from, to, mode, hazards }) {
  const costing = mode === 'pedestrian' ? 'pedestrian' : 'auto';
  const base = { locations: [{ lon: from[0], lat: from[1] }, { lon: to[0], lat: to[1] }], costing, units: 'kilometers', language: 'pt-BR' };
  const [primary] = await valhalla(base);
  const active = hazards.filter((h) => h.status === 'alagado' || h.status === 'risco');
  primary.hazards = hazardsOnRoute(primary.coords, active);
  // pontos na própria origem/destino não têm como ser evitados
  const atEnds = new Set(active.filter((h) => haversine(h.coords, from) <= h.radiusM + 80 || haversine(h.coords, to) <= h.radiusM + 80).map((h) => h.id));
  const crossed = primary.hazards.filter((id) => !atEnds.has(id));
  if (!crossed.length) {
    return atEnds.size && primary.hazards.length
      ? { primary, alternative: null, outcome: 'ponta-em-risco', note: 'A origem ou o destino fica numa área de risco; o resto do caminho está livre.' }
      : { primary, alternative: null, outcome: 'livre' };
  }

  // Evita os pontos cruzados e os ativos próximos do trajeto (para não cair em outro),
  // respeitando o limite de perímetro total de polígonos do servidor público (~10 km).
  const near = active
    .map((h) => ({ h, d: pointLineDistance(h.coords, primary.coords), crossed: crossed.includes(h.id) }))
    // nunca exclui a área onde a pessoa está saindo ou chegando
    .filter((x) => !atEnds.has(x.h.id))
    .filter((x) => x.crossed || x.d <= 1500)
    .sort((a, b) => Number(b.crossed) - Number(a.crossed) || a.d - b.d);
  const exclude = [];
  let perimeter = 0;
  for (const { h } of near) {
    const r = h.radiusM + 40;
    if (perimeter + 2 * Math.PI * r > config.routing.maxExcludePerimeterM) break;
    perimeter += 2 * Math.PI * r;
    exclude.push(circlePolygon(h.coords, r, 10));
  }
  if (!exclude.length) return { primary, alternative: null, outcome: 'sem-desvio', note: 'O ponto de risco fica na própria origem ou no destino.' };
  const isNoPath = (e) => e.status === 400 && /"error_code":44[23]|No path/i.test(e.body || '');
  let alt;
  try {
    try {
      [alt] = await valhalla({ ...base, exclude_polygons: exclude });
    } catch (e) {
      // sem caminho evitando tudo: tenta evitar só os pontos que a rota principal cruza
      const onlyCrossed = near.filter((x) => x.crossed).map((x) => circlePolygon(x.h.coords, x.h.radiusM + 40, 10));
      if (!isNoPath(e) || onlyCrossed.length === exclude.length || !onlyCrossed.length) throw e;
      [alt] = await valhalla({ ...base, exclude_polygons: onlyCrossed });
    }
  } catch (e) {
    const noPath = isNoPath(e);
    return {
      primary, alternative: null, outcome: 'sem-desvio',
      note: noPath ? 'Não há caminho que evite os pontos de risco.' : 'O serviço de rotas não conseguiu calcular o desvio agora.',
      error: `${e.message} ${e.body || ''}`.trim(),
    };
  }
  alt.hazards = hazardsOnRoute(alt.coords, active);
  if (alt.durationS === primary.durationS && alt.distanceM === primary.distanceM) {
    return { primary, alternative: null, outcome: 'sem-desvio', note: 'Não há caminho que evite os pontos de risco.' };
  }
  const extraS = alt.durationS - primary.durationS;
  const limitS = Math.max(primary.durationS * config.routing.maxExtraRatio, config.routing.maxExtraMinutes * 60);
  alt.extraS = extraS;
  if (extraS > limitS) {
    return { primary, alternative: alt, outcome: 'desvio-longo', note: `O desvio acrescenta ${Math.round(extraS / 60)} min, acima do razoável para este trajeto.` };
  }
  return { primary, alternative: alt, outcome: 'desvio' };
}
