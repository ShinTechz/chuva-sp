import { haversine } from './geo.js';

/**
 * Série de um pluviômetro para o gráfico "medido x previsto".
 * Passado: o CEMADEN só expõe acumulados (1 h, 3 h, 6 h...), então as 6 horas anteriores
 * saem das diferenças entre eles, distribuídas por igual dentro de cada faixa:
 *   -1 h = acc1h; -2 h e -3 h = (acc3h - acc1h) / 2; -4 h a -6 h = (acc6h - acc3h) / 3.
 * Futuro: chuva prevista por hora no ponto mais próximo da grade do Open-Meteo.
 */
export function pastFromAcc(acc) {
  const h1 = acc?.h1, h3 = acc?.h3, h6 = acc?.h6;
  if (h1 == null || h3 == null || h6 == null) return null;
  const r = (v) => +Math.max(0, v).toFixed(1);
  const b3 = r((h3 - h1) / 2);
  const b6 = r((h6 - h3) / 3);
  return [
    { offset: -6, mm: b6, kind: 'media-3h' },
    { offset: -5, mm: b6, kind: 'media-3h' },
    { offset: -4, mm: b6, kind: 'media-3h' },
    { offset: -3, mm: b3, kind: 'media-2h' },
    { offset: -2, mm: b3, kind: 'media-2h' },
    { offset: -1, mm: r(h1), kind: 'medido' },
  ];
}

export function nearestGridPoint(grid, coords) {
  let best = null, bd = Infinity;
  for (const g of grid || []) {
    const d = haversine(coords, g.coords);
    if (d < bd) { bd = d; best = g; }
  }
  return best;
}

/** Próximas `n` horas a partir da hora local atual (inclui a hora corrente). */
export function nextHours(point, nowLocal, n = 6) {
  if (!point) return null;
  const start = `${nowLocal.slice(0, 13)}:00`;
  const i = point.hours.findIndex((h) => h.time === start);
  if (i < 0) return null;
  return point.hours.slice(i, i + n).map((h) => ({ time: h.time, mm: h.precipitation === null ? null : +h.precipitation.toFixed(1) }));
}

export function gaugeSeries(station, grid, nowLocal) {
  if (!station?.online) return null;
  const past = pastFromAcc(station.acc);
  const next = station.coords ? nextHours(nearestGridPoint(grid, station.coords), nowLocal) : null;
  if (!past && !next) return null;
  return { past, next };
}
