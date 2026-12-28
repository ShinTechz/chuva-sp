// Zonas de chuva e de calor no estilo mapa de TV: interpola a previsão do servidor (server/lib/zones.js)
// e pinta em faixas. Chuva: 1 = fraca, 2 = moderada, 3 = forte (OMM). Calor: faixas do NWS.
const KM_PER_DEG = 111.32;
export const BANDS = {
  rain: [[98, 182, 203, 0.38], [43, 110, 210, 0.48], [122, 52, 190, 0.56]],
  heat: [[255, 214, 90, 0.2], [245, 132, 38, 0.27], [205, 32, 44, 0.32]],
};
const LAST = 2;
const mercY = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const invY = (y) => (360 / Math.PI) * (Math.atan(Math.exp(y)) - Math.PI / 4);
// folga para um ponto com nota cheia não sumir na média com os vizinhos: na dúvida, a zona mais grave
const bandOf = (score) => Math.min(LAST, Math.floor(score + 0.15) - 1);

/** Pontos da malha da cidade (finos) por cima dos da malha do estado (grossos), com o alcance de cada um em km. */
export function fieldPoints(statePoints, cityGrid, cityBbox, cols) {
  const cell = cityBbox ? ((cityBbox[2] - cityBbox[0]) / cols) * KM_PER_DEG * 0.92 : 0;
  return [
    ...(statePoints || []).map((p) => ({ ...p, km: 14, cell: 33 })),
    ...(cityGrid || []).map((p) => ({ ...p, km: Math.max(1.8, 0.62 * cell), cell: Math.max(3, cell) })),
  ];
}

/** Média ponderada das notas num lugar. null fora da área coberta. */
export function sampleField(points, [lon, lat]) {
  const kx = KM_PER_DEG * Math.cos((lat * Math.PI) / 180);
  let w = 0, rain = 0, heat = 0, hw = 0, near = Infinity;
  for (const p of points) {
    const dx = (lon - p.coords[0]) * kx, dy = (lat - p.coords[1]) * KM_PER_DEG;
    const d2 = dx * dx + dy * dy;
    if (d2 > 25 * p.km * p.km) continue;
    near = Math.min(near, Math.sqrt(d2) / p.cell);
    const k = Math.exp(-d2 / (2 * p.km * p.km)) / (p.km * p.km);
    w += k; rain += k * p.rainScore;
    if (p.heat != null) { hw += k; heat += k * p.heatScore; }
  }
  if (!w || near > 1.8) return null;
  return { rain: rain / w, heat: hw ? heat / hw : 0 };
}

/**
 * Pinta as zonas num retângulo, recortadas no contorno do estado. Onde há chuva e calor, vale a mais grave
 * (empate: chuva), porque misturar as cores não se lê; o toque no mapa mostra as duas. null se não há zona.
 */
export function renderZones({ points, outline, ext, width = 320, show = { rain: true, heat: true } }) {
  if (!points.length) return null;
  const [w, s, e, n] = ext;
  const y0 = mercY(n), y1 = mercY(s);
  const H = Math.max(2, Math.round((width * (y0 - y1)) / (((e - w) * Math.PI) / 180)));
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(width, H);
  let any = false;
  for (let j = 0; j < H; j++) {
    const lat = invY(y0 - ((j + 0.5) / H) * (y0 - y1));
    for (let i = 0; i < width; i++) {
      const v = sampleField(points, [w + ((i + 0.5) / width) * (e - w), lat]);
      if (!v) continue;
      const rain = show.rain ? bandOf(v.rain) : -1, heat = show.heat ? bandOf(v.heat) : -1;
      const b = Math.max(rain, heat);
      if (b < 0) continue;
      const [r, g, bl, a] = BANDS[rain >= heat ? 'rain' : 'heat'][b];
      const k = (j * width + i) * 4;
      img.data[k] = r; img.data[k + 1] = g; img.data[k + 2] = bl; img.data[k + 3] = Math.round(a * 255);
      any = true;
    }
  }
  if (!any) return null;
  ctx.putImageData(img, 0, 0);
  // borda suave: a previsão não sabe a rua em que a zona termina (sem suporte a filter, fica a borda seca)
  const sharp = document.createElement('canvas');
  sharp.width = width; sharp.height = H;
  sharp.getContext('2d').drawImage(canvas, 0, 0);
  ctx.clearRect(0, 0, width, H);
  ctx.filter = 'blur(7px)';
  ctx.drawImage(sharp, 0, 0);
  ctx.filter = 'none';
  if (outline) {
    ctx.globalCompositeOperation = 'destination-in';
    ctx.beginPath();
    for (const ring of outline) ring.forEach(([lon, lat], i) => ctx[i ? 'lineTo' : 'moveTo'](((lon - w) / (e - w)) * width, ((y0 - mercY(lat)) / (y0 - y1)) * H));
    ctx.fill();
  }
  return { url: canvas.toDataURL('image/png'), coordinates: [[w, n], [e, n], [e, s], [w, s]] };
}

const inside = (ring, [x, y]) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
};
/** Números escritos no mapa: a sensação ou os mm/h de cada ponto que está numa zona, só em terra. */
export function zoneValues(points, outline, show) {
  return (points || []).flatMap((p) => {
    const rain = show.rain ? bandOf(p.rainScore) : -1, heat = show.heat ? bandOf(p.heatScore) : -1;
    if (Math.max(rain, heat) < 0 || (outline && !outline.some((r) => inside(r, p.coords)))) return [];
    const text = rain < heat ? `${Math.round(p.heat)}°` : `${(p.peak >= 1 ? Math.round(p.peak) : p.peak).toLocaleString('pt-BR')} mm/h`;
    return [{ coords: p.coords, kind: rain < heat ? 'heat' : 'rain', text, sort: -Math.max(p.rainScore, p.heatScore) }];
  });
}

export const RAIN_ZONE = ['Sem chuva prevista', 'Chuva fraca prevista', 'Chuva moderada prevista', 'Chuva forte prevista'];
export const HEAT_ZONE = ['Sem zona de calor', 'Atenção: calor', 'Calor forte', 'Perigo: calor extremo'];
export const zoneLevel = (score) => Math.max(0, bandOf(score) + 1);
