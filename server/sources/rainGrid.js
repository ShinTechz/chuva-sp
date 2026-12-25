import { fetchJson, SourceError } from '../lib/http.js';

/**
 * Grade de chuva e de calor: previsão horária do Open-Meteo numa malha de pontos sobre a região
 * (uma chamada só, várias coordenadas). Substitui o radar público, que no plano
 * gratuito só vai até zoom 7 e não mostra nada útil na escala de bairro.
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

export async function getRainGrid(region) {
  const pts = gridPoints(region);
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${pts.map((p) => p[1]).join(',')}&longitude=${pts.map((p) => p[0]).join(',')}` +
    `&hourly=precipitation,precipitation_probability,apparent_temperature&timezone=${encodeURIComponent(region.timezone)}&forecast_days=3`;
  const raw = await fetchJson('Open-Meteo (grade)', url, { timeoutMs: 15_000 });
  const list = Array.isArray(raw) ? raw : [raw];
  if (list.length !== pts.length) throw new SourceError('Open-Meteo (grade)', 'número de pontos na resposta não confere');
  return list.map((r, i) => {
    if (!Array.isArray(r?.hourly?.time) || r.hourly.time.length !== r.hourly.precipitation?.length) throw new SourceError('Open-Meteo (grade)', 'série horária inválida');
    const at = (field, k) => (Number.isFinite(r.hourly[field]?.[k]) ? r.hourly[field][k] : null);
    return { coords: pts[i], hours: r.hourly.time.map((t, k) => ({ time: t, precipitation: at('precipitation', k), probability: at('precipitation_probability', k), feels: at('apparent_temperature', k) })) };
  });
}

/** Resume cada ponto da malha para a janela escolhida (pico e soma da chuva, maior chance de chuva e maior sensação) */
export function summarizeGrid(grid, windowTimes) {
  const set = new Set(windowTimes);
  return grid.map((g) => {
    const hours = g.hours.filter((h) => set.has(h.time));
    const vals = hours.map((h) => h.precipitation ?? 0);
    const top = (field) => { const v = hours.map((h) => h[field]).filter((x) => Number.isFinite(x)); return v.length ? Math.max(...v) : null; };
    return { coords: g.coords, peak: +Math.max(0, ...vals).toFixed(1), sum: +vals.reduce((a, b) => a + b, 0).toFixed(1), probability: top('probability'), feels: top('feels') };
  });
}
