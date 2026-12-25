// Gera regions/<id>/flood-streets.json: a geometria das ruas de cada ponto de alagamento,
// tirada dos mesmos tiles vetoriais OpenStreetMap que o mapa usa (OpenFreeMap, zoom 14).
// - main: a rua que dá nome ao ponto, num trecho de até `reach` metros do ponto
// - around: as outras ruas dentro do raio do ponto
// Assim o mapa pinta a rua inteira em qualquer zoom, sem depender de quais tiles estão na tela.
// Uso: npm run bake:streets -- santos
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { streetKeys, bareName, clipLines, reachOf, ROAD_CLASSES } from '../src/map/hazardStreets.js';

const id = process.argv[2] || 'santos';
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'server', 'regions', id);
const { default: region } = await import(`../server/regions/${id}/index.js`);
const Z = 14;
const UA = { 'user-agent': 'chuva-santos-mvp/0.1 (projeto de portfolio; uso local)' };

const tileJson = await (await fetch('https://tiles.openfreemap.org/planet', { headers: UA })).json();
const template = tileJson.tiles[0];
console.log(`tiles: ${template}`);

const lon2x = (lon) => Math.floor(((lon + 180) / 360) * 2 ** Z);
const lat2y = (lat) => { const r = (lat * Math.PI) / 180; return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** Z); };
const tiles = new Map();
async function tile(x, y) {
  const k = `${x}/${y}`;
  if (!tiles.has(k)) {
    const res = await fetch(template.replace('{z}', Z).replace('{x}', x).replace('{y}', y), { headers: UA });
    if (!res.ok) throw new Error(`tile ${k}: HTTP ${res.status}`);
    tiles.set(k, new VectorTile(new PbfReader(new Uint8Array(await res.arrayBuffer()))));
  }
  return tiles.get(k);
}
const linesOf = (g) => (g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []);
const round = (lines) => lines.map((l) => l.map(([a, b]) => [+a.toFixed(6), +b.toFixed(6)]));

const out = {};
for (const p of region.floodPoints) {
  const reach = reachOf(p);
  const dLat = reach / 111_320, dLon = reach / (111_320 * Math.cos((p.coords[1] * Math.PI) / 180));
  const xs = [lon2x(p.coords[0] - dLon), lon2x(p.coords[0] + dLon)];
  const ys = [lat2y(p.coords[1] + dLat), lat2y(p.coords[1] - dLat)];
  const keys = streetKeys(p.name);
  const main = [], around = [];
  for (let x = xs[0]; x <= xs[1]; x++) {
    for (let y = ys[0]; y <= ys[1]; y++) {
      const t = await tile(x, y);
      const named = t.layers.transportation_name;
      for (let i = 0; keys.length && named && i < named.length; i++) {
        const f = named.feature(i);
        const n = bareName(f.properties.name);
        if (n && keys.some((k) => n.includes(k))) clipLines(linesOf(f.toGeoJSON(x, y, Z).geometry), p, reach, main);
      }
      const roads = t.layers.transportation;
      for (let i = 0; roads && i < roads.length; i++) {
        const f = roads.feature(i);
        if (!ROAD_CLASSES.includes(f.properties.class)) continue;
        clipLines(linesOf(f.toGeoJSON(x, y, Z).geometry), p, p.radiusM, around);
      }
    }
  }
  out[p.id] = { main: round(main), around: round(around) };
  console.log(`${p.id.padEnd(20)} rua principal: ${main.length ? `${main.length} trechos` : 'NÃO ACHOU (fica só o entorno)'}, entorno: ${around.length} trechos`);
}
writeFileSync(join(dir, 'flood-streets.json'), JSON.stringify(out));
console.log(`gravado ${join(dir, 'flood-streets.json')} (${tiles.size} tiles)`);
