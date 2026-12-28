// Gera server/regions/sp/{municipios,alagamentos}.json: os 645 municípios de SP e os
// pontos de alagamento com fonte oficial. Rode de novo para atualizar.
// Uso: npm run bake:state
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { haversine, bboxOf, inPolygons, simplifyRing } from '../server/lib/geo.js';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'server', 'regions', 'sp');
const UA = { 'user-agent': 'chuva-santos-mvp/0.1 (projeto de portfolio; uso local)' };
const get = async (url, as = 'json') => {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`HTTP ${r.status} em ${url}`);
  return r[as]();
};
const fold = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const r5 = (c) => c.map((n) => +n.toFixed(5));
/** contornos externos simplificados (6 m), sem buracos: usados no mapa e no desvio da rota */
const outline = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).map(([ring]) => [simplifyRing(ring.map(r5), 6)]);
const title = (s) => s.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (m) => m.toUpperCase());

/** nome sem espaço sobrando e sem CAIXA ALTA */
const readable = (s) => { const t = String(s).replace(/\s+/g, ' ').trim().slice(0, 90); return (t === t.toUpperCase() ? title(t) : t).replace(/ (Da|De|Do|Das|Dos|E)(?= )/g, (m) => m.toLowerCase()); };

// municípios: contorno do IBGE + sede (centro urbano) da lista kelvins/municipios-brasileiros
const malha = await get('https://servicodados.ibge.gov.br/api/v3/malhas/estados/35?intrarregiao=municipio&qualidade=intermediaria&formato=application/vnd.geo+json');
const uf = await get('https://servicodados.ibge.gov.br/api/v3/malhas/estados/35?qualidade=maxima&formato=application/vnd.geo+json');
const ufGeom = uf.features[0].geometry;
writeFileSync(join(out, 'estado.json'), JSON.stringify((ufGeom.type === 'Polygon' ? [ufGeom.coordinates] : ufGeom.coordinates).map(([r]) => simplifyRing(r, 120).map(([x, y]) => [+x.toFixed(4), +y.toFixed(4)]))));
const csv = await get('https://raw.githubusercontent.com/kelvins/municipios-brasileiros/main/csv/municipios.csv', 'text');
const seats = new Map(csv.split('\n').slice(1).map((l) => l.trim().split(',')).filter((c) => c[5] === '35')
  .map((c) => [Number(c[0]), { name: c[1], center: [Number(c[3]), Number(c[2])] }]));
const cities = malha.features.map((f) => {
  const ibge = Number(f.properties.codarea);
  const seat = seats.get(ibge);
  if (!seat) throw new Error(`sede não encontrada: ${ibge}`);
  const polys = (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).map((p) => p.map((ring) => ring.map((c) => c.map((n) => +n.toFixed(4)))));
  return { id: fold(seat.name), ibge, name: seat.name, center: seat.center, bbox: bboxOf(polys), polys };
}).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
if (cities.length !== 645) throw new Error(`esperava 645 municípios, vieram ${cities.length}`);
const cityAt = (p) => cities.find((c) => inPolygons(p, c.polys));

// setores de risco de inundação, enchente, enxurrada e alagamento do Serviço Geológico do Brasil
const points = {};
const add = (city, p) => { (points[city.id] ||= []).push(p); };
const q = new URLSearchParams({ where: "uf='SP'", outFields: 'objectid,municipio,local,tipolo_g1,tipolo_g2,tipolo_g3,data_setor', outSR: '4326', geometryPrecision: '5', f: 'geojson' });
const sgb = await get(`https://geoportal.sgb.gov.br/server/rest/services/gestaoterritorial/risco/MapServer/0/query?${q}`);
for (const f of sgb.features) {
  const p = f.properties;
  const kind = [p.tipolo_g1, p.tipolo_g2, p.tipolo_g3].find((t) => /inunda|alaga|enxurrada|enchente/i.test(t || ''));
  if (!kind || !f.geometry) continue;
  const poly = outline(f.geometry);
  const b = bboxOf(poly);
  const coords = r5([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]);
  const city = cityAt(coords);
  if (!city) continue;
  const d = p.data_setor;
  const year = d ? Number(typeof d === 'number' ? new Date(d).getUTCFullYear() : String(d).slice(0, 4)) : null;
  add(city, {
    id: `sgb-${p.objectid}`, name: readable(p.local || 'Área de risco'), detail: `Setor de risco de ${kind.toLowerCase()}`, neighborhood: city.name,
    poly, coords, radiusM: Math.round(Math.min(400, Math.max(80, haversine([b[0], b[1]], [b[2], b[3]]) / 2))),
    evidence: [{ source: 'Serviço Geológico do Brasil', url: 'https://geoportal.sgb.gov.br/', ...(year ? { year } : {}) }],
  });
}

// capital: ocorrências de alagamento e inundação registradas pela Prefeitura (GeoSampa), agrupadas a cada 150 m
const sp = cities.find((c) => c.ibge === 3550308);
const wfs = (layer) => get(`https://wfs.geosampa.prefeitura.sp.gov.br/geoserver/geoportal/wfs?service=WFS&version=2.0.0&request=GetFeature&outputFormat=application/json&srsName=EPSG:4326&typeNames=geoportal:${layer}`);
const occ = [];
for (const layer of ['risco_ocorrencia_alagamento', 'risco_ocorrencia_inundacao']) {
  const j = await wfs(layer);
  occ.push(...j.features.filter((f) => f.geometry).map((f) => ({ coords: f.geometry.coordinates, date: f.properties.dt_ocorrencia?.slice(0, 10), area: f.properties.nm_subprefeitura?.replace(/^\w+ - /, '') })));
}
// capital: áreas de risco hidrológico vistoriadas pela Prefeitura, com contorno
const areas = new Map();
for (const f of (await wfs('risco_hidrologico')).features) {
  const p = f.properties;
  if (!f.geometry) continue;
  const key = p.sg_area_risco_hidrologico || p.nm_area_risco_hidrologico;
  if (!areas.has(key)) areas.set(key, { name: p.nm_area_risco_hidrologico, area: p.nm_subprefeitura, kinds: new Set(), years: [], poly: [] });
  const a = areas.get(key);
  a.poly.push(...outline(f.geometry));
  if (p.tx_tipo_processo) a.kinds.add(p.tx_tipo_processo.toLowerCase());
  if (p.dt_vistoria) a.years.push(Number(p.dt_vistoria.slice(0, 4)));
}
for (const [key, a] of areas) {
  const b = bboxOf(a.poly);
  add(sp, {
    id: `rh-${fold(key)}`, name: readable(a.name || 'Área de risco'), detail: `Área de risco de ${[...a.kinds].join(' e ') || 'inundação'}`, neighborhood: title(a.area || 'São Paulo'),
    poly: a.poly, coords: r5([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]), radiusM: Math.round(Math.min(400, Math.max(80, haversine([b[0], b[1]], [b[2], b[3]]) / 2))),
    evidence: [{ source: 'GeoSampa, Prefeitura de São Paulo', url: 'https://geosampa.prefeitura.sp.gov.br/', ...(a.years.length ? { year: Math.max(...a.years) } : {}) }],
  });
}

// nomes de rua já buscados numa rodada anterior
const oldFile = join(out, 'alagamentos.json');
const named = new Map((existsSync(oldFile) ? JSON.parse(readFileSync(oldFile, 'utf8'))[sp.id] || [] : []).map((p) => [p.id, p]));
const groups = [];
for (const o of occ) {
  const g = groups.find((x) => haversine(x.coords, o.coords) <= 150);
  if (g) { g.dates.add(o.date); g.n++; } else groups.push({ coords: o.coords, n: 1, dates: new Set([o.date]), area: o.area });
}
for (const g of groups) {
  const id = `gs-${g.coords.map((n) => n.toFixed(4)).join('_')}`;
  const old = named.get(id);
  // nome da rua pelo Photon (1 por segundo: servidor público)
  const r = old ? null : await get(`https://photon.komoot.io/reverse?lat=${g.coords[1]}&lon=${g.coords[0]}&limit=3&radius=0.15`).catch(() => null);
  const p = r?.features?.map((f) => f.properties).find((x) => x.type === 'street' || x.street);
  const dates = [...g.dates].filter(Boolean).sort();
  add(sp, {
    id, name: old ? old.name : p ? (p.type === 'street' ? p.name : p.street) : `Ponto em ${title(g.area || 'São Paulo')}`,
    detail: `${g.n} ${g.n === 1 ? 'ocorrência' : 'ocorrências'} na Prefeitura`, neighborhood: old?.neighborhood || p?.district || title(g.area || 'São Paulo'),
    coords: r5(g.coords), radiusM: 120,
    evidence: [{ source: 'GeoSampa, Prefeitura de São Paulo', url: 'https://geosampa.prefeitura.sp.gov.br/', year: Number(dates.at(-1)?.slice(0, 4)) || undefined }],
  });
  if (!old) await new Promise((r2) => setTimeout(r2, 1000));
}

writeFileSync(join(out, 'municipios.json'), JSON.stringify(cities));
writeFileSync(join(out, 'alagamentos.json'), JSON.stringify(points));
console.log(`${cities.length} municípios; ${Object.values(points).flat().length} pontos em ${Object.keys(points).length} municípios (capital: ${points[sp.id]?.length ?? 0})`);
