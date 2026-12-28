// Gera regions/sp/estacoes.json: posição aproximada dos pluviômetros do CEMADEN no estado.
// O endpoint público de dados do CEMADEN não traz coordenadas, então geocodificamos
// o nome da estação (geralmente um bairro ou morro) via Nominatim/OSM, 1 req/s.
// Só estações que transmitiram nos últimos 30 dias. Precisa do municipios.json (bake:state).
// Uso: npm run bake
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inPolygons } from '../server/lib/geo.js';
import { getStateGauges, parseCemadenDate } from '../server/sources/cemaden.js';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'server', 'regions');
const read = (f) => (existsSync(join(dir, f)) ? JSON.parse(readFileSync(join(dir, f), 'utf8')) : {});
const out = join(dir, 'sp', 'estacoes.json');
const known = read('sp/estacoes.json');
const manual = read('santos/stations.json');
const cities = new Map(read('sp/municipios.json').map((c) => [c.ibge, c]));
const UA = { 'user-agent': 'chuva-santos-mvp/0.1 (projeto de portfolio; uso local)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const stations = (await getStateGauges()).filter((s) => Date.now() - Date.parse(parseCemadenDate(s.datahoraUltimovalor) || 0) < 30 * 86400_000);
console.log(`${stations.length} estações ativas nos últimos 30 dias`);

const clean = (n) => n.replace(/^(Sabesp|EE|HUVET|Caminho|Seminário)\s*-\s*/i, '').replace(/\d+$/, '').replace(/\s*-\s*Cota.*$/i, '').trim();
const titleCity = (s) => s.toLowerCase().replace(/(^|\s)\S/g, (m) => m.toUpperCase());

for (const s of stations) {
  const key = String(s.idestacao);
  const city = cities.get(Number(s.codibge));
  if (known[key] || manual[key] || !city) continue;
  const [w, so, e, n] = city.bbox;
  const q = `${clean(s.nomeestacao)}, ${titleCity(s.cidade)}, SP`;
  const r = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=jsonv2&limit=1&countrycodes=br&viewbox=${[w, n, e, so].join(',')}&bounded=1`, { headers: UA });
  const j = r.ok ? await r.json() : [];
  const norm = (x) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const token = norm(clean(s.nomeestacao)).split(/\s+/).filter((w) => w.length > 3 && !['morro', 'jardim', 'vila', 'parque'].includes(w))[0];
  if (j[0] && token && !norm(j[0].display_name).includes(token)) {
    console.log('rej ', s.nomeestacao, '->', j[0].display_name.slice(0, 60), '(nome não confere)');
  } else if (j[0] && inPolygons([+j[0].lon, +j[0].lat], city.polys)) {
    known[key] = { name: s.nomeestacao, coords: [+(+j[0].lon).toFixed(5), +(+j[0].lat).toFixed(5)], precision: 'aproximada', matched: j[0].display_name.slice(0, 90) };
    console.log('ok  ', s.nomeestacao, '->', known[key].matched);
  } else console.log('nada', s.nomeestacao, `(${q})`);
  await sleep(1100);
}
writeFileSync(out, JSON.stringify(known));
console.log(`salvo em ${out}`);
