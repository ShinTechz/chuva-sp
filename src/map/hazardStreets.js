// Ruas dos pontos de alagamento.
// Caminho principal: geometria pré-gerada (scripts/bake-streets.mjs) a partir dos tiles OSM em zoom 14,
// para a rua aparecer inteira em qualquer zoom. Reserva: recorte dos tiles já carregados no mapa.
// - main: a rua que dá nome ao ponto (ex.: "Av. Conselheiro Nébias"), num trecho maior
// - around: as outras ruas dentro do raio do ponto
export const ROAD_CLASSES = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service'];
const M_PER_DEG = 111_320;
const GENERIC = /\b(avenida|av|rua|r|praca|pca|travessa|alameda|governador|gov|general|gen|conselheiro|cons|doutor|dr|almirante|alm|presidente|pres|antiga|de|da|do|das|dos)\b/g;

const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[.,()]/g, ' ');
export const bareName = (s) => fold(s).replace(GENERIC, ' ').replace(/\s+/g, ' ').trim();

/** Palavras que identificam a rua, sem tipo de via nem título ("Av. Gen. Francisco Glicério" -> "francisco glicerio"). */
export function streetKeys(name) {
  if (/^\s*pra[çc]a\b/i.test(name)) return []; // praça não é rua: fica só o entorno
  return fold(name).split(/\bantiga\b/).map((part) => part.replace(GENERIC, ' ').replace(/\s+/g, ' ').trim()).filter((k) => k.length >= 4);
}

/** Até onde a rua principal é pintada a partir do ponto. */
export const reachOf = (h) => Math.max(600, h.radiusM * 3);

function distM(h, [lon, lat]) {
  const dx = (lon - h.coords[0]) * M_PER_DEG * Math.cos((h.coords[1] * Math.PI) / 180);
  const dy = (lat - h.coords[1]) * M_PER_DEG;
  return Math.sqrt(dx * dx + dy * dy);
}

/** Recorta cada linha nos trechos com vértices a até `r` metros do ponto. */
export function clipLines(lines, h, r, out) {
  for (const line of lines) {
    let cur = [];
    for (const p of line) {
      if (distM(h, p) <= r) cur.push(p);
      else { if (cur.length > 1) out.push(cur); cur = []; }
    }
    if (cur.length > 1) out.push(cur);
  }
  return out;
}

const linesOf = (g) => (g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []);
const feature = (h, main, lines) => ({ type: 'Feature', properties: { id: h.id, status: h.status, main }, geometry: { type: 'MultiLineString', coordinates: lines } });

/**
 * @param map    mapa MapLibre (para a reserva com tiles carregados)
 * @param hazards pontos com status
 * @param baked  { [id]: { main, around } } pré-gerado, ou null
 */
export function computeHazardStreets(map, hazards, baked) {
  const active = hazards.filter((h) => h.status !== 'normal');
  const features = [];
  const missing = [];
  for (const h of active) {
    const b = baked?.[h.id];
    if (b && (b.main.length || b.around.length)) {
      if (b.main.length) features.push(feature(h, true, b.main));
      if (b.around.length) features.push(feature(h, false, b.around));
    } else missing.push(h);
  }
  if (missing.length && map?.getSource('omt')) {
    const roads = map.querySourceFeatures('omt', { sourceLayer: 'transportation', filter: ['in', ['get', 'class'], ['literal', ROAD_CLASSES]] });
    const named = map.querySourceFeatures('omt', { sourceLayer: 'transportation_name' });
    for (const h of missing) {
      const keys = streetKeys(h.name);
      const main = [];
      if (keys.length) for (const f of named) { const n = bareName(f.properties?.name); if (n && keys.some((k) => n.includes(k))) clipLines(linesOf(f.geometry), h, reachOf(h), main); }
      const around = [];
      for (const f of roads) clipLines(linesOf(f.geometry), h, h.radiusM, around);
      if (main.length) features.push(feature(h, true, main));
      if (around.length) features.push(feature(h, false, around));
    }
  }
  return { type: 'FeatureCollection', features };
}
