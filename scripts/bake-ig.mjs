// Gera server/regions/sp/ig-inundacao.json: áreas de risco de inundação mapeadas pelo Instituto Geológico do Estado (DataGEO).
// Uso: npm run bake:ig, depois de bake:state (precisa dos municípios e pula o que já está em alagamentos.json).
import { readFileSync, writeFileSync } from 'node:fs';
import { haversine, bboxOf, inPolygons, simplifyRing } from '../server/lib/geo.js';

const dir = new URL('../server/regions/sp/', import.meta.url);
const read = (f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
const cities = read('municipios.json'), known = read('alagamentos.json');
const r = await fetch('https://datageo.ambiente.sp.gov.br/geoserver/datageo/ows?service=WFS&version=1.1.0&request=GetFeature&outputFormat=application/json&srsName=EPSG:4326&typeName=datageo:VWM_AREA_RISCO_INUNDACAO_IG_2014_POL');
if (!r.ok) throw new Error(`DataGEO: HTTP ${r.status}`);
const { features } = await r.json();
if (features.length < 500) throw new Error(`DataGEO: só ${features.length} áreas, esperava mais de 500`);
const out = {}, ids = new Set();
for (const f of features) {
  const { Cod_area: code, Risco: level, Ano: year } = f.properties;
  if (!f.geometry || level === 'Baixo') continue;
  const poly = f.geometry.coordinates.map(([ring]) => [simplifyRing(ring.map((c) => c.slice(0, 2).map((n) => +n.toFixed(5))), 6)]);
  const b = bboxOf(poly);
  const coords = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2].map((n) => +n.toFixed(5));
  const city = cities.find((c) => inPolygons(coords, c.polys));
  if (!city || (known[city.id] || []).some((p) => haversine(p.coords, coords) < 150 || (p.poly && inPolygons(coords, p.poly)))) continue;
  let id = `ig-${city.id}-${code.trim()}`;
  while (ids.has(id)) id += 'x';
  ids.add(id);
  (out[city.id] ||= []).push({
    id, name: `Área de inundação em ${city.name}`, detail: `Risco ${level.toLowerCase()} de inundação`, neighborhood: city.name, poly, coords,
    radiusM: Math.round(Math.min(400, Math.max(80, haversine([b[0], b[1]], [b[2], b[3]]) / 2))),
    evidence: [{ source: 'Instituto Geológico (SP)', url: 'https://datageo.ambiente.sp.gov.br/', year: Number(year) }],
  });
}
writeFileSync(new URL('ig-inundacao.json', dir), JSON.stringify(out));
console.log(Object.entries(out).map(([k, v]) => `${k} ${v.length}`).join(', '));
