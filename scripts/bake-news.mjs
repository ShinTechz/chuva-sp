// Gera server/regions/sp/noticias-auto.json: lugares alagados citados em jornais da região desde 2024, com data e link.
// Aceita só o que dá para situar: cruzamento que existe no mapa, ou rua curta na cidade citada. O servidor roda isto sozinho uma vez por dia (server/news.js). Uso manual: npm run bake:news
import { mkdirSync, existsSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cityAt, cityList, getRegion } from '../server/regions/index.js';
import { haversine } from '../server/lib/geo.js';
import { floodMentions, fold, from, streetKey, textOf } from './flood-news.mjs';
import { around, between, cut, sameStreet, streetsIn, tilesOf, TMP as tmp, UA } from './streets.mjs';

const SITES = { 'santaportal.com.br': 'Santa Portal', 'vtvnews.com.br': 'VTV News', 'www.boqnews.com': 'Boqnews', 'www.guarulhosweb.com.br': 'GuarulhosWeb', 'www.guarulhoshoje.com.br': 'Guarulhos Hoje', 'visaooeste.com.br': 'Visão Oeste', 'www.girosa.com.br': 'Giro S/A', 'folhadoabc.com.br': 'Folha do ABC', 'www.cubatao.sp.gov.br': 'Prefeitura de Cubatão', 'osasco.sp.gov.br': 'Prefeitura de Osasco' };
mkdirSync(tmp, { recursive: true });
// matéria que lista a região inteira: só valem estas cidades
const REGION = new Set(['santos', 'sao-vicente', 'cubatao', 'guaruja', 'praia-grande', 'mongagua', 'itanhaem', 'bertioga']);

// 1. matérias, pela busca aberta de cada jornal
const posts = new Map();
await Promise.all(Object.keys(SITES).map(async (site) => {
  // cópia do dia: rodar de novo depois de uma queda não pede tudo outra vez aos jornais
  let file = join(tmp, `${site}-${new Date().toISOString().slice(0, 10)}.json`);
  if (!existsSync(file)) {
    const found = new Map();
    let whole = true;
    for (const term of ['alagamento', 'alagada']) for (let page = 1; page <= 10; page++) {
      let r = null;
      for (let n = 0; n < 3 && !(r?.ok || r?.status === 400); n++) r = await fetch(`https://${site}/wp-json/wp/v2/posts?search=${term}&after=2024-01-01T00:00:00&per_page=50&page=${page}&_fields=date,link,title,content`, { headers: UA, signal: AbortSignal.timeout(20_000) }).catch(() => null);
      if (!r?.ok) { if (r?.status !== 400) { console.warn(`${site}: página ${page} de "${term}" sem resposta`); whole = false; } break; }
      const list = await r.json();
      for (const p of list) if (from(site, p.link)) found.set(p.link, p);
      if (list.length < 50) break;
    }
    // jornal fora do ar hoje: vale a última cópia completa, para os lugares dele não sumirem do mapa
    const older = readdirSync(tmp).filter((x) => x.startsWith(`${site}-2`)).sort();
    if (whole || !older.length) { writeFileSync(file, JSON.stringify([...found.values()])); for (const x of older) rmSync(join(tmp, x)); } else file = join(tmp, older.at(-1));
  }
  const list = JSON.parse(readFileSync(file, 'utf8'));
  for (const p of list) if (from(site, p.link)) posts.set(p.link, { ...p, site });
  console.log(SITES[site], list.length);
}));

// 2. vias citadas como alagadas e cidades candidatas de cada matéria
const hits = [];
for (const p of posts.values()) {
  const title = textOf(p.title.rendered), body = textOf(p.content.rendered);
  const named = cityList.filter((c) => title.includes(c.name) || new RegExp(`(?:\\b[Ee]m|cidade de|município de|Prefeitura de|Defesa Civil de|^|\\n)\\s*${c.name}(?![\\wÀ-ÿ])`).test(body));
  for (const m of floodMentions(body)) hits.push({ ...m, cities: (named.length > 3 ? named.filter((c) => title.includes(c.name) || m.text.includes(c.name) || REGION.has(c.id)) : named).map((c) => c.id), sure: named.filter((c) => title.includes(c.name) || m.text.includes(c.name) || named.length === 1).map((c) => c.id), date: p.date.slice(0, 10), url: p.link, source: SITES[p.site] });
}
const need = {};
for (const h of hits) for (const c of h.cities) for (const n of [h.street, ...h.refs]) { const k = streetKey(n); if (k.join('').length > 3) (need[c] ||= new Set()).add(n); }
console.log(`${posts.size} matérias, ${hits.length} citações, ${Object.keys(need).length} cidades candidatas`);

// 3. geometria dessas ruas, até 10 km do centro de cada cidade
const words = new Set(hits.flatMap((h) => [h.street, ...h.refs]).flatMap(streetKey));
const streets = await streetsIn(Object.keys(need).flatMap((city) => {
  const { bbox: [w, s, e, n], center: [x, y] } = getRegion(city);
  return tilesOf([Math.max(w, x - 0.1), Math.max(s, y - 0.09), Math.min(e, x + 0.1), Math.min(n, y + 0.09)]);
}), (key) => key.some((w) => words.has(w)));
console.log(`${streets.length} trechos de rua`);
const cache = new Map();
const linesOf = (city, name) => {
  const id = streetKey(name).join(' ');
  if (!cache.has(id)) cache.set(id, Object.groupBy(streets.filter(sameStreet(name)), (x) => cityAt(x.line[x.line.length >> 1]) || 'fora'));
  return (cache.get(id)[city] || []).map((x) => x.line);
};
const pointsOf = (city, name) => linesOf(city, name).flat();
const crossing = (city, a, b) => { let best = null, d = 40; const B = pointsOf(city, b); for (const p of pointsOf(city, a)) for (const q of B) if (Math.abs(p[0] - q[0]) < 5e-4 && Math.abs(p[1] - q[1]) < 5e-4) { const m = haversine(p, q); if (m < d) [best, d] = [p, m]; } return best; };

// 4. só fica o que cai em uma única cidade
const places = [];
let lost = 0;
for (const h of hits) {
  const found = [];
  for (const ref of h.refs) { const at = h.cities.map((c) => [c, crossing(c, h.street, ref)]).filter((x) => x[1]); if (at.length === 1) found.push({ city: at[0][0], coords: at[0][1], detail: `Perto de ${ref}` }); }
  // "entre a rua B e a rua C": um lugar só, com o trecho exato
  if (h.between && found.length === 2 && found[0].city === found[1].city && haversine(found[0].coords, found[1].coords) < 2000) {
    const [p, q] = found, line = cut(linesOf(p.city, h.street), between(p.coords, q.coords)), on = line.flat();
    const mid = [(p.coords[0] + q.coords[0]) / 2, (p.coords[1] + q.coords[1]) / 2];
    if (on.length) found.splice(0, 2, { city: p.city, coords: on.reduce((x, y) => (haversine(y, mid) < haversine(x, mid) ? y : x)), detail: `Entre ${h.refs[0]} e ${h.refs[1]}`, line });
  }
  if (!h.refs.length) {
    const at = h.sure.map((c) => [c, pointsOf(c, h.street)]).filter((x) => x[1].length);
    if (at.length === 1) {
      const [xs, ys] = [0, 1].map((i) => at[0][1].map((p) => p[i]));
      const lo = [Math.min(...xs), Math.min(...ys)], hi = [Math.max(...xs), Math.max(...ys)], mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
      if (haversine(lo, hi) <= 600) found.push({ city: at[0][0], coords: at[0][1].reduce((a, p) => (haversine(p, mid) < haversine(a, mid) ? p : a)), detail: 'Rua inteira, citada em notícia de alagamento', line: cut(linesOf(at[0][0], h.street), () => true) });
    }
  }
  if (!found.length) lost++;
  for (const f of found) {
    let p = places.find((x) => haversine(x.coords, f.coords) < 120);
    if (!p) places.push(p = { ...f, street: h.street, events: new Map() });
    if (!p.events.has(h.date)) p.events.set(h.date, { source: h.source, url: h.url, date: h.date });
  }
}
const out = {};
for (const p of places) {
  const events = [...p.events.values()].sort((a, b) => b.date.localeCompare(a.date));
  (out[p.city] ||= []).push({
    id: `na-${p.city}-${p.coords.map((n) => n.toFixed(4)).join('_')}`, name: p.street, neighborhood: cityList.find((c) => c.id === p.city).name,
    detail: p.detail,
    coords: p.coords.map((n) => +n.toFixed(5)), radiusM: 150, line: p.line || cut(linesOf(p.city, p.street), around(p.coords, 150)), evidence: events,
  });
}
const target = new URL('../server/regions/sp/noticias-auto.json', import.meta.url);
const before = existsSync(target) ? Object.values(JSON.parse(readFileSync(target, 'utf8')).cities || {}).flat().length : 0;
if (places.length < Math.max(30, before * 0.8)) throw new Error(`só ${places.length} lugares (antes ${before}): mantive o arquivo anterior`);
// troca de uma vez: o servidor nunca lê o arquivo pela metade
writeFileSync(new URL(`${target}.tmp`), JSON.stringify({ updatedAt: new Date().toISOString(), articles: posts.size, cities: out }));
renameSync(new URL(`${target}.tmp`), target);
console.log(`${places.length} lugares; ${lost} citações sem posição clara, fora`);
for (const [c, l] of Object.entries(out)) console.log(c, l.length, l.map((p) => `${fold(p.name)} [${p.evidence.length}]`).join('; ').slice(0, 400));
