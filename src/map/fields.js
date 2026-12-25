// Campos contínuos de chuva e de calor: interpolam a grade do Open-Meteo (e, na chuva do período
// "Agora", os pluviômetros do CEMADEN) numa imagem suave que vai para o mapa como raster.
// Kernel gaussiano normalizado: sem bolhas, sem padrão de linhas da grade.

const KM_PER_DEG = 111.32;

const RAIN_RAMPS = {
  claro: [
    [0.15, [98, 182, 203, 0]],
    [0.5, [98, 182, 203, 0.22]],
    [2.5, [62, 150, 184, 0.38]],
    [6, [27, 73, 101, 0.48]],
    [15, [18, 50, 72, 0.6]],
  ],
  escuro: [
    [0.15, [98, 182, 203, 0]],
    [0.5, [98, 182, 203, 0.24]],
    [2.5, [98, 182, 203, 0.42]],
    [6, [160, 220, 228, 0.5]],
    [15, [210, 244, 243, 0.62]],
  ],
};

// Calor em zonas, como no mapa da TV: cor quase chapada em cada faixa de sensação (27°, 32° e 41°)
// e passagem curta entre elas. As faixas são as mesmas de server/lib/outlook.js.
const HEAT_RAMP = [
  [26.6, [247, 201, 72, 0]],
  [27.4, [247, 201, 72, 0.16]],
  [31.6, [247, 180, 60, 0.18]],
  [32.4, [240, 122, 36, 0.22]],
  [40.6, [232, 96, 40, 0.27]],
  [41.4, [200, 30, 60, 0.32]],
];

function color(ramp, v) {
  if (v <= ramp[0][0]) return ramp[0][1];
  for (let i = 1; i < ramp.length; i++) {
    const [b, cb] = ramp[i];
    if (v <= b) {
      const [a, ca] = ramp[i - 1];
      const t = (v - a) / (b - a);
      return ca.map((x, k) => x + (cb[k] - x) * t);
    }
  }
  return ramp.at(-1)[1];
}

const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/**
 * @param grid    [{coords:[lon,lat], peak}] (resumo da janela)
 * @param gauges  [{coords, h1}] medição da última hora, ou [] fora do período "Agora"
 * @returns {url, coordinates} para uma fonte "image" do MapLibre, ou null
 */
export function renderRainField({ grid, gauges = [], theme = 'claro', ...area }) {
  if (!grid?.length) return null;
  const pts = [
    ...grid.map((g) => ({ coords: g.coords, v: g.peak ?? 0 })),
    ...gauges.filter((g) => g.coords && Number.isFinite(g.h1)).map((g) => ({ coords: g.coords, v: g.h1, sigmaKm: 1.1, w: 2.5 })), // pluviômetro: influência local
  ];
  return pts.some((p) => p.v >= 0.15) ? renderField({ ...area, pts, ramp: RAIN_RAMPS[theme] || RAIN_RAMPS.claro }) : null;
}

/**
 * Zonas de sensação térmica. Null quando nenhum ponto chega à primeira faixa ou quando há chuva
 * moderada ou mais: as duas cores juntas viram cinza, e a chuva é o que mais importa. Os valores seguem escritos.
 */
export function renderHeatField({ grid, ...area }) {
  const pts = (grid || []).filter((g) => Number.isFinite(g.feels)).map((g) => ({ coords: g.coords, v: g.feels }));
  if ((grid || []).some((g) => g.peak >= 2.5)) return null;
  return pts.some((p) => p.v >= 27) ? renderField({ ...area, pts, ramp: HEAT_RAMP }) : null;
}

function renderField({ pts: input, ramp, bbox, cols, rows, width = 260 }) {
  const [minLon, minLat, maxLon, maxLat] = bbox;
  const cellLon = (maxLon - minLon) / cols;
  const cellLat = (maxLat - minLat) / rows;
  const ext = [minLon - cellLon, minLat - cellLat, maxLon + cellLon, maxLat + cellLat];
  const cosLat = Math.cos(((minLat + maxLat) / 2) * Math.PI / 180);
  const kx = KM_PER_DEG * cosLat, ky = KM_PER_DEG;
  const spanX = (ext[2] - ext[0]) * kx, spanY = (ext[3] - ext[1]) * ky;
  const W = width, H = Math.max(2, Math.round(width * (spanY / spanX)));
  const cellKm = Math.max(cellLon * kx, cellLat * ky);
  const pts = input.map((q) => ({ x: q.coords[0], y: q.coords[1], v: q.v, w: q.w ?? 1, s2: 2 * (q.sigmaKm ?? 0.85 * cellKm) ** 2 }));
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(W, H);
  for (let j = 0; j < H; j++) {
    const lat = ext[3] - ((j + 0.5) / H) * (ext[3] - ext[1]);
    for (let i = 0; i < W; i++) {
      const lon = ext[0] + ((i + 0.5) / W) * (ext[2] - ext[0]);
      let sw = 0, sv = 0;
      for (const p of pts) {
        const dx = (lon - p.x) * kx, dy = (lat - p.y) * ky;
        const w = p.w * Math.exp(-(dx * dx + dy * dy) / p.s2);
        sw += w; sv += w * p.v;
      }
      const v = sw > 1e-6 ? sv / sw : 0;
      // some suavemente fora da área coberta pela grade
      const ox = Math.max(minLon - lon, lon - maxLon, 0) / cellLon;
      const oy = Math.max(minLat - lat, lat - maxLat, 0) / cellLat;
      const edge = 1 - smooth(Math.max(ox, oy));
      const c = color(ramp, v);
      const k = (j * W + i) * 4;
      img.data[k] = c[0]; img.data[k + 1] = c[1]; img.data[k + 2] = c[2];
      img.data[k + 3] = Math.round(c[3] * edge * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return {
    url: canvas.toDataURL('image/png'),
    coordinates: [[ext[0], ext[3]], [ext[2], ext[3]], [ext[2], ext[1]], [ext[0], ext[1]]],
  };
}
