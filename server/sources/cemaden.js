import { fetchJson, SourceError } from '../lib/http.js';
import { haversine } from '../lib/geo.js';

const ACC_KEYS = { acc1hr: 'h1', acc24hr: 'h24' };

/** "16/12/26 09:10" (UTC, verificado comparando com o relógio) -> ISO */
export function parseCemadenDate(s) {
  const m = /^(\d{2})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2})$/.exec(String(s || '').trim());
  if (!m) return null;
  const [, d, mo, y, h, mi] = m.map(Number);
  const date = new Date(Date.UTC(2000 + y, mo - 1, d, h, mi));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Folga entre o relógio da estação e o nosso. */
export const CLOCK_MS = 2 * 60_000;

/** "-" significa "sem chuva registrada na janela"; número = mm acumulados */
export function parseAcc(v) {
  if (v === '-' || v === null || v === undefined || v === '') return 0;
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
  return Number.isFinite(n) && n >= 0 && n < 1000 ? n : null;
}

export function normalizeStations(raw, region, now = Date.now()) {
  if (!Array.isArray(raw)) throw new SourceError('CEMADEN', 'formato inesperado (esperava lista)');
  const wanted = new Set(region.cemaden.ibge);
  const staleMs = region.cemaden.staleAfterMin * 60_000;
  return raw
    .filter((s) => s && wanted.has(Number(s.codibge)))
    .map((s) => {
      const lastReadingAt = parseCemadenDate(s.datahoraUltimovalor);
      const ageMs = lastReadingAt ? now - Date.parse(lastReadingAt) : Infinity;
      const acc = {};
      for (const [k, short] of Object.entries(ACC_KEYS)) acc[short] = parseAcc(s[k]);
      const pos = region.stations[String(s.idestacao)] || null;
      return {
        id: String(s.idestacao),
        ibge: Number(s.codibge),
        owner: 'CEMADEN',
        name: String(s.nomeestacao || '').trim(),
        city: String(s.cidade || '').trim(),
        coords: pos?.coords || null,
        positionPrecision: pos?.precision || null,
        lastReadingAt,
        online: ageMs <= staleMs && ageMs > -CLOCK_MS, // leitura "do futuro": relógio da estação errado, não dá para dizer a idade
        acc,
      };
    })
    .sort((a, b) => Number(b.online) - Number(a.online) || (b.acc.h24 ?? 0) - (a.acc.h24 ?? 0));
}

/** Todas as estações do estado numa chamada; cada cidade filtra as suas. */
export async function getStateGauges(uf = 'SP') {
  const raw = await fetchJson('CEMADEN', `https://resources.cemaden.gov.br/graficos/interativo/getJson2.php?uf=${uf}`, { timeoutMs: 20_000 });
  if (!Array.isArray(raw)) throw new SourceError('CEMADEN', 'formato inesperado (esperava lista)');
  return raw;
}

/** Só as estações da cidade e das vizinhas. */
export function gaugesFor(all, region) {
  const ibge = new Set(region.cemaden.ibge);
  return { stations: all.filter((s) => ibge.has(s.ibge)) };
}

/** Maior chuva medida na última hora num raio, só estações online com posição. */
export function nearbyRain(stations, coords, radiusM = 3000) {
  let best = null;
  for (const s of stations) {
    if (!s.online || !s.coords) continue;
    const d = haversine(coords, s.coords);
    if (d > radiusM) continue;
    if (!best || (s.acc.h1 ?? 0) > (best.acc.h1 ?? 0)) best = { ...s, distanceM: Math.round(d) };
  }
  return best;
}
