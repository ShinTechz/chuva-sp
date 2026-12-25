// Gera regions/<id>/stations.json: posição aproximada dos pluviômetros do CEMADEN.
// O endpoint público de dados do CEMADEN não traz coordenadas, então geocodificamos
// o nome da estação (geralmente um bairro ou morro) via Nominatim/OSM, 1 req/s.
// Uso: npm run bake -- santos
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const id = process.argv[2] || 'santos';
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'server', 'regions', id);
const { default: region } = await import(`../server/regions/${id}/index.js`);
const out = join(dir, 'stations.json');
const known = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : {};
const UA = { 'user-agent': 'chuva-santos-mvp/0.1 (projeto de portfolio; uso local)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const raw = await (await fetch(`https://resources.cemaden.gov.br/graficos/interativo/getJson2.php?uf=${region.cemaden.uf}`, { headers: UA })).json();
const stations = raw.filter((s) => region.cemaden.ibge.includes(Number(s.codibge)));
console.log(`${stations.length} estações em ${region.cemaden.ibge.length} municípios`);

const [a, b, c, d] = region.bbox;
const pad = 0.12;
const viewbox = [a - pad, d + pad, c + pad, b - pad].join(',');
const clean = (n) => n.replace(/^(Sabesp|EE|HUVET|Caminho|Seminário)\s*-\s*/i, '').replace(/\d+$/, '').replace(/\s*-\s*Cota.*$/i, '').trim();
const titleCity = (s) => s.toLowerCase().replace(/(^|\s)\S/g, (m) => m.toUpperCase());

for (const s of stations) {
  const key = String(s.idestacao);
  if (known[key]) continue;
  const q = `${clean(s.nomeestacao)}, ${titleCity(s.cidade)}, SP`;
  const r = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=jsonv2&limit=1&countrycodes=br&viewbox=${viewbox}&bounded=1`, { headers: UA });
  const j = r.ok ? await r.json() : [];
  const norm = (x) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const token = norm(clean(s.nomeestacao)).split(/\s+/).filter((w) => w.length > 3 && !['morro', 'jardim', 'vila', 'parque'].includes(w))[0];
  if (j[0] && token && !norm(j[0].display_name).includes(token)) {
    console.log('rej ', s.nomeestacao, '->', j[0].display_name.slice(0, 60), '(nome não confere)');
  } else if (j[0]) {
    known[key] = { name: s.nomeestacao, coords: [+(+j[0].lon).toFixed(5), +(+j[0].lat).toFixed(5)], precision: 'aproximada', matched: j[0].display_name.slice(0, 90) };
    console.log('ok  ', s.nomeestacao, '->', known[key].matched);
  } else console.log('nada', s.nomeestacao, `(${q})`);
  await sleep(1100);
}
writeFileSync(out, JSON.stringify(known, null, 2));
console.log(`salvo em ${out}`);
