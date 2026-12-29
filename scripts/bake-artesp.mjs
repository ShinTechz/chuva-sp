// Gera server/regions/sp/rodovias.json: trechos de rodovia concedida que alagaram em dois dias diferentes ou mais, nos registros da ARTESP.
// Uso: npm run bake:artesp, depois de bake:state (precisa dos municípios). A ARTESP atualiza a base todo dia. Licença CC BY.
import { readFileSync, writeFileSync } from 'node:fs';
import { haversine, inPolygons } from '../server/lib/geo.js';
import { groupFloods } from './flood-roads.mjs';

const dir = new URL('../server/regions/sp/', import.meta.url);
const cities = JSON.parse(readFileSync(new URL('municipios.json', dir), 'utf8'));
const page = 5000, rows = [];
for (let total = 1; rows.length < total;) {
  const filters = encodeURIComponent('{"EVENTO":"ALAGAMENTO"}');
  const r = await fetch(`https://dadosabertos.artesp.sp.gov.br/api/3/action/datastore_search?resource_id=0eafd37e-8bcd-46ce-9c60-65f4858e3831&filters=${filters}&sort=_id&limit=${page}&offset=${rows.length}`, { headers: { 'user-agent': 'chuva-sp/1.0' }, signal: AbortSignal.timeout(60_000) });
  if (!r.ok) throw new Error(`ARTESP: HTTP ${r.status}`);
  const { result } = await r.json();
  total = result.total;
  if (!result.records.length) break;
  rows.push(...result.records);
}
if (rows.length < 3000) throw new Error(`ARTESP: só ${rows.length} registros, esperava mais de 3000`);
const out = {};
let n = 0;
for (const p of groupFloods(rows, haversine)) {
  const city = cities.find((c) => inPolygons(p.coords, c.polys));
  if (!city) continue; // coordenada fora do estado: registro com erro
  (out[city.id] ||= []).push({ ...p, neighborhood: city.name });
  n++;
}
writeFileSync(new URL('rodovias.json', dir), JSON.stringify(out));
console.log(`${rows.length} registros, ${n} trechos em ${Object.keys(out).length} cidades`);
