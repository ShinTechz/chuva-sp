// Ícones e padrões do mapa desenhados em canvas (nítidos em telas retina, sem arquivos extras).
import { POI } from './poi.js';

const R = 2; // pixelRatio

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w * R; c.height = h * R;
  const ctx = c.getContext('2d');
  ctx.scale(R, R);
  return [c, ctx];
}
const img = (ctx, w, h) => ctx.getImageData(0, 0, w * R, h * R);

function badge(color, draw, size = 34) {
  const [, ctx] = canvas(size, size);
  const m = size / 2;
  ctx.shadowColor = 'rgba(11,29,42,0.28)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 1.5;
  ctx.beginPath(); ctx.arc(m, m, m - 4, 0, Math.PI * 2); ctx.fillStyle = '#FFFFFF'; ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.beginPath(); ctx.arc(m, m, m - 6.5, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
  draw(ctx, m);
  return img(ctx, size, size);
}

function waves(ctx, m, color = '#FFFFFF') {
  ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.lineCap = 'round';
  for (const dy of [-3.5, 2.5]) {
    ctx.beginPath();
    ctx.moveTo(m - 7, m + dy);
    ctx.quadraticCurveTo(m - 3.5, m + dy - 3, m, m + dy);
    ctx.quadraticCurveTo(m + 3.5, m + dy + 3, m + 7, m + dy);
    ctx.stroke();
  }
}

function warn(ctx, m) {
  ctx.fillStyle = '#3A2600';
  ctx.beginPath(); ctx.roundRect(m - 1.6, m - 7, 3.2, 9, 1.6); ctx.fill();
  ctx.beginPath(); ctx.arc(m, m + 5.5, 1.8, 0, Math.PI * 2); ctx.fill();
}

function drop(ctx, m, color = '#FFFFFF') {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(m, m - 7);
  ctx.bezierCurveTo(m + 2, m - 3.5, m + 5.5, m - 0.5, m + 5.5, m + 2.5);
  ctx.arc(m, m + 2.5, 5.5, 0, Math.PI);
  ctx.bezierCurveTo(m - 5.5, m - 0.5, m - 2, m - 3.5, m, m - 7);
  ctx.fill();
}

function hatch(base, stripe) {
  const s = 12;
  const [, ctx] = canvas(s, s);
  ctx.fillStyle = base; ctx.fillRect(0, 0, s, s);
  ctx.strokeStyle = stripe; ctx.lineWidth = 2.4;
  for (const o of [-s, 0, s]) { ctx.beginPath(); ctx.moveTo(o, s); ctx.lineTo(o + s, 0); ctx.stroke(); }
  return img(ctx, s, s);
}

function dot(fill, stroke, size = 16) {
  const [, ctx] = canvas(size, size);
  const m = size / 2;
  ctx.beginPath(); ctx.arc(m, m, m - 2.5, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = stroke; ctx.stroke();
  return img(ctx, size, size);
}

/** Ícone de comércio: círculo da cor do tipo com o desenho em branco. */
function poiBadge({ color, d }, size = 26) {
  const [, ctx] = canvas(size, size);
  const m = size / 2, k = 0.58;
  ctx.beginPath(); ctx.arc(m, m, m - 1.5, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
  ctx.lineWidth = 1.5; ctx.strokeStyle = '#FFFFFF'; ctx.stroke();
  ctx.translate(m - 12 * k, m - 12 * k); ctx.scale(k, k);
  ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(new Path2D(d));
  return img(ctx, size, size);
}

export function installImages(map, t) {
  const add = (id, data) => { if (map.hasImage(id)) map.removeImage(id); map.addImage(id, data, { pixelRatio: R }); };
  add('hz-alagado', badge(t.flood, (c, m) => waves(c, m)));
  add('hz-risco', badge(t.risk, warn));
  add('hz-normal', dot(t.pointFill, t.point));
  add('rp-alagado', badge(t.flood, (c, m) => drop(c, m), 30));
  add('rp-intransitavel', badge('#B3261E', (c, m) => waves(c, m), 30));
  add('rp-pocas', badge('#62B6CB', (c, m) => drop(c, m, '#0B2A3C'), 30));
  add('rp-seco', badge('#8FA6B2', (c, m) => drop(c, m), 30));
  for (const [k, g] of Object.entries(POI)) add(`poi-${k}`, poiBadge(g));
  add('hatch-flood', hatch(t.flood, '#FFFFFF'));
}
