import { fetchJson, SourceError } from '../lib/http.js';
import { MODELS, mergeModels } from '../lib/models.js';
import { rainScore, heatScore, heatIndex } from '../lib/zones.js';

const num = (v) => (Number.isFinite(v) ? v : null);

/**
 * Grade de chuva: previsão horária do Open-Meteo numa malha de pontos sobre a região
 * (uma chamada só, várias coordenadas).
 * Resolução real é a do modelo (alguns km): a malha serve para mostrar onde chove mais.
 */
export function gridPoints(region) {
  const [minLon, minLat, maxLon, maxLat] = region.bbox;
  const { cols, rows } = region.rainGrid;
  const pts = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      pts.push([+(minLon + ((c + 0.5) / cols) * (maxLon - minLon)).toFixed(4), +(minLat + ((r + 0.5) / rows) * (maxLat - minLat)).toFixed(4)]);
    }
  }
  return pts;
}

export const gridUrl = (region, pts, days = 3) => `https://api.open-meteo.com/v1/forecast?latitude=${pts.map((p) => p[1]).join(',')}&longitude=${pts.map((p) => p[0]).join(',')}` +
    `&hourly=precipitation,precipitation_probability,temperature_2m,relative_humidity_2m&timezone=${encodeURIComponent(region.timezone)}&forecast_days=${days}${MODELS}`;
/** Cada ponto conta como uma consulta: repetir na hora depois de um 429 só estoura mais o limite por minuto. */
export const getRainGrid = async (region, pts = gridPoints(region), days = 3) => parseGrid(pts, await fetchJson('Open-Meteo (grade)', gridUrl(region, pts, days), { timeoutMs: 25_000, retries: 0 }));
export function parseGrid(pts, raw) {
  const list = (Array.isArray(raw) ? raw : [raw]).map((r) => ({ ...r, hourly: mergeModels(r.hourly) }));
  if (list.length !== pts.length) throw new SourceError('Open-Meteo (grade)', 'número de pontos na resposta não confere');
  return list.map((r, i) => {
    if (!Array.isArray(r?.hourly?.time) || r.hourly.time.length !== r.hourly.precipitation?.length) throw new SourceError('Open-Meteo (grade)', 'série horária inválida');
    return { coords: pts[i], hours: r.hourly.time.map((t, k) => ({ time: t, precipitation: num(r.hourly.precipitation[k]), probability: num(r.hourly.precipitation_probability?.[k]), heat: heatIndex(num(r.hourly.temperature_2m?.[k]), num(r.hourly.relative_humidity_2m?.[k])) })) };
  });
}

/** As próximas `n` horas, no pior dos pontos recebidos em cada hora. Para um lugar, passe só o ponto da malha mais perto dele. */
export function cityHours(grid, nowLocal, n = 24) {
  const start = `${nowLocal.slice(0, 13)}:00`;
  const i = grid?.[0]?.hours.findIndex((h) => h.time === start) ?? -1;
  if (i < 0) return null;
  return grid[0].hours.slice(i, i + n).map(({ time }, k) => {
    const hs = grid.map((g) => g.hours[i + k]).filter((h) => h?.time === time);
    const max = (key) => { const v = hs.map((h) => h[key]).filter((x) => x != null); return v.length ? Math.max(...v) : null; };
    return { time, mm: max('precipitation'), prob: max('probability'), heat: max('heat') };
  });
}

/** Resume cada ponto da malha para a janela: pico e soma da chuva, sensação máxima e as notas das zonas */
export function summarizeGrid(grid, windowTimes) {
  const set = new Set(windowTimes);
  return grid.map((g) => {
    const hs = g.hours.filter((h) => set.has(h.time));
    const vals = hs.map((h) => h.precipitation ?? 0);
    const heats = hs.map((h) => h.heat).filter((v) => v != null);
    const peak = +Math.max(0, ...vals).toFixed(1), sum = +vals.reduce((a, b) => a + b, 0).toFixed(1);
    const prob = Math.max(0, ...hs.map((h) => h.probability ?? 0));
    const heat = heats.length ? Math.max(...heats) : null;
    return { coords: g.coords, peak, sum, prob, heat, rainScore: +rainScore(peak).toFixed(2), heatScore: +heatScore(heat).toFixed(2) };
  });
}
