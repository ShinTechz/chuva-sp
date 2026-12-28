// Ruas com nome tiradas dos blocos de mapa que o app já usa (OpenFreeMap, zoom 14) e recorte do trecho de cada ponto.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { haversine } from '../server/lib/geo.js';
import { streetKey } from './flood-news.mjs';

export const UA = { 'user-agent': 'chuva-app/0.1' };
export const TMP = join(tmpdir(), 'chuva-news');
export const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const Z = 14, N = 2 ** Z;
const tx = (lon) => Math.floor(((lon + 180) / 360) * N), ty = (lat) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * N);

/** Blocos que cobrem um retângulo [oeste, sul, leste, norte]. */
export function tilesOf([w, s, e, n]) {
  const out = [];
  for (let i = tx(w); i <= tx(e); i++) for (let j = ty(n); j <= ty(s); j++) out.push(`${i}/${j}`);
  return out;
}

// o bloco simplifica retas longas: um ponto a cada ~30 m, para cruzamento e recorte não se perderem
export const dense = (l) => l.flatMap((p, i) => { if (!i) return [p]; const q = l[i - 1], n = Math.ceil(haversine(q, p) / 30); return Array.from({ length: n }, (_, k) => [0, 1].map((d) => q[d] + ((p[d] - q[d]) * (k + 1)) / n)); });

/** Ruas dos blocos pedidos, como { key, line }. Guarda os blocos em disco para retomar depois de uma queda. */
export async function streetsIn(tiles, keep = () => true) {
  mkdirSync(TMP, { recursive: true });
  const { tiles: [template] } = await (await fetch('https://tiles.openfreemap.org/planet', { headers: UA, signal: AbortSignal.timeout(20_000) })).json();
  const streets = [], queue = [...new Set(tiles)];
  await Promise.all(Array.from({ length: 12 }, async () => {
    while (queue.length) {
      const [x, y] = queue.pop().split('/');
      const file = join(TMP, `${x}-${y}.pbf`);
      for (let n = 0; n < 3 && !existsSync(file); n++) {
        const r = await fetch(template.replace('{z}', Z).replace('{x}', x).replace('{y}', y), { headers: UA, signal: AbortSignal.timeout(20_000) }).catch(() => null);
        if (r?.ok) writeFileSync(file, new Uint8Array(await r.arrayBuffer())); else await wait(1000 * (n + 1));
      }
      if (!existsSync(file)) throw new Error(`bloco ${x}/${y} sem resposta: rode de novo para continuar`);
      const layer = new VectorTile(new PbfReader(new Uint8Array(readFileSync(file)))).layers.transportation_name;
      for (let i = 0; i < (layer?.length || 0); i++) {
        const t = layer.feature(i), key = streetKey(String(t.properties.name || ''));
        if (!key.length || !keep(key)) continue;
        const g = t.toGeoJSON(+x, +y, Z).geometry;
        for (const line of g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []) streets.push({ key, line: dense(line) });
      }
    }
  }));
  return streets;
}

/** A mesma rua: todas as palavras do nome procurado aparecem no nome do mapa. */
export const sameStreet = (name) => { const k = streetKey(name); return (x) => k.length > 0 && k.every((w) => x.key.includes(w)); };

/** Pedaços das linhas cujos pontos passam em `inside`, com 5 casas (cerca de 1 m). */
export function cut(lines, inside) {
  const out = [];
  for (const line of lines) {
    let run = [];
    for (const p of [...line, null]) {
      if (p && inside(p)) run.push(p.map((n) => +n.toFixed(5)));
      else { if (run.length > 1) out.push(run); run = []; }
    }
  }
  return out;
}

/** Em volta de um ponto, ou entre dois cruzamentos (margem para rua que faz curva). */
export const around = (c, m) => (p) => haversine(p, c) <= m;
export const between = (a, b) => { const d = haversine(a, b); return (p) => haversine(p, a) + haversine(p, b) <= d * 1.1 + 20; };
