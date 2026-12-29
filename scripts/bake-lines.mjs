// Gera server/regions/sp/trechos.json: o trecho de rua a pintar em cada ponto de alagamento que não vem com área desenhada.
// Os pontos de notícia coletada trazem o próprio trecho (bake:news). Uso: npm run bake:lines
import { readFileSync, writeFileSync } from 'node:fs';
import { haversine } from '../server/lib/geo.js';
import { around, cut, sameStreet, streetsIn, tilesOf } from './streets.mjs';

const read = (f) => JSON.parse(readFileSync(new URL(`../server/regions/${f}`, import.meta.url), 'utf8'));
const points = [...read('santos/flood-points.json'), ...['alagamentos', 'noticias', 'rodovias'].flatMap((f) => Object.values(read(`sp/${f}.json`)).flat())].filter((p) => !p.poly);
const streets = await streetsIn(points.flatMap(({ coords: [x, y] }) => tilesOf([x - 0.003, y - 0.003, x + 0.003, y + 0.003])));
const cells = new Map(); // só compara com ruas por perto
const cell = ([x, y]) => `${Math.round(x * 200)}/${Math.round(y * 200)}`;
for (const s of streets) for (const c of new Set(s.line.map(cell))) (cells.get(c) || cells.set(c, []).get(c)).push(s);

const out = {}, none = [];
let byNear = 0;
for (const p of points) {
  const [x, y] = p.coords;
  const near = [...new Set([-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => cells.get(cell([x + i / 200, y + j / 200])) || [])))];
  let mine = near.filter(sameStreet(p.name));
  // nome diferente no mapa: vale a rua que passa a até 25 m do ponto
  if (!cut(mine.map((s) => s.line), around(p.coords, 150)).length) {
    const best = near.map((s) => [s, Math.min(...s.line.map((q) => haversine(q, p.coords)))]).sort((a, b) => a[1] - b[1])[0];
    mine = best?.[1] <= 25 ? near.filter((s) => s.key.join() === best[0].key.join()) : [];
    if (mine.length) byNear++;
  }
  const line = cut(mine.map((s) => s.line), around(p.coords, 150));
  if (line.length) out[p.id] = line; else none.push(p.name);
}
if (Object.keys(out).length < points.length * 0.7) throw new Error('poucos trechos encontrados: mantive o arquivo anterior');
writeFileSync(new URL('../server/regions/sp/trechos.json', import.meta.url), JSON.stringify(out));
console.log(`${points.length} pontos, ${Object.keys(out).length} com trecho (${byNear} pela rua mais próxima), ${none.length} sem: ${none.slice(0, 30).join('; ')}`);
