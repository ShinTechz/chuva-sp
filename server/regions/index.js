import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { haversine, inBbox, inPolygons } from '../lib/geo.js';
import santos from './santos/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const readJson = (f, fallback) => (existsSync(join(here, 'sp', f)) ? JSON.parse(readFileSync(join(here, 'sp', f), 'utf8')) : fallback);

// Os 645 municípios de SP (npm run bake:state). Cidade com curadoria própria (Santos) sobrescreve o que é gerado.
const cities = readJson('municipios.json');
// SGB e GeoSampa + Instituto Geológico + ruas da Baixada conferidas à mão + rodovias da ARTESP. `line` = trecho de rua a pintar (npm run bake:lines)
const built = new Map(); // cidades já montadas
const lines = readJson('trechos.json', {});
const withLine = (p) => (lines[p.id] ? { ...p, line: lines[p.id] } : p);
const floodPoints = {};
for (const f of ['alagamentos.json', 'ig-inundacao.json', 'noticias.json', 'rodovias.json']) for (const [id, list] of Object.entries(readJson(f, {}))) (floodPoints[id] ||= []).push(...list.map(withLine));
const santosZone = (coords) => santos.zones.reduce((a, b) => (haversine(b.coords, coords) < haversine(a.coords, coords) ? b : a)).id;
const santosRoads = (floodPoints[santos.id] || []).filter((p) => p.id.startsWith('art-')).map((p) => ({ ...p, zone: santosZone(p.coords) }));
floodPoints[santos.id] = santos.floodPoints = [...santos.floodPoints.map(withLine), ...santosRoads];

/** Data da última coleta de notícias, ou null. */
export let newsAt = null;
/** Lê as notícias coletadas (bake:news). Perto de um ponto já cadastrado viram histórico dele; o resto é ponto novo. Pode rodar de novo com o servidor no ar. */
export function loadNews() {
  const news = readJson('noticias-auto.json', {});
  for (const list of Object.values(floodPoints)) {
    list.splice(0, list.length, ...list.filter((p) => !p.auto));
    for (const p of list) if (p.evidence?.some((e) => e.auto)) p.evidence = p.evidence.filter((e) => !e.auto);
  }
  for (const [id, list] of Object.entries(news.cities || {})) for (const p of list) {
    const all = (floodPoints[id] ||= []), evidence = p.evidence.map((e) => ({ ...e, auto: true }));
    const same = all.find((x) => !x.poly && !x.auto && haversine(x.coords, p.coords) <= Math.max(150, x.radiusM));
    if (same) same.evidence = [...same.evidence, ...evidence.filter((e) => !same.evidence.some((o) => o.url === e.url))];
    else all.push({ ...p, evidence, auto: true, ...(id === santos.id && { zone: santosZone(p.coords) }) });
  }
  newsAt = news.updatedAt || null;
  built.clear();
}
const stations = { ...readJson('estacoes.json', {}), ...santos.stations };
const curated = { [santos.id]: santos };
const COAST = new Set(['bertioga', 'cananeia', 'caraguatatuba', 'cubatao', 'guaruja', 'iguape', 'ilha-comprida', 'ilhabela', 'itanhaem', 'mongagua', 'peruibe', 'praia-grande', 'santos', 'sao-sebastiao', 'sao-vicente', 'ubatuba']);

export const defaultRegion = santos.id;
export const cityList = cities.map(({ id, name }) => ({ id, name }));
export const stateBbox = cities.reduce(([a, b, c, d], { bbox: [e, f, g, h] }) => [Math.min(a, e), Math.min(b, f), Math.max(c, g), Math.max(d, h)], [Infinity, Infinity, -Infinity, -Infinity]);

/** Contorno do estado, para recortar as zonas do mapa. */
export const stateOutline = readJson('estado.json', null);

/** Município que contém o ponto [lon,lat], ou null fora do estado. */
export const cityAt = (coords) => cities.find((c) => inBbox(coords, c.bbox) && inPolygons(coords, c.polys))?.id ?? null;

/** O estado como uma região só: malha das zonas do mapa (um ponto a cada ~30 km) e todos os pluviômetros. */
export const state = { id: 'sp', timezone: santos.timezone, stations, cemaden: { ibge: cities.map((c) => c.ibge), staleAfterMin: santos.cemaden.staleAfterMin } };
const STEP = 0.3;
const [W, S, E, N] = stateBbox;
export const statePoints = Array.from({ length: Math.ceil((N - S) / STEP) }, (_, r) => Array.from({ length: Math.ceil((E - W) / STEP) }, (_, c) => [+(W + (c + 0.5) * STEP).toFixed(3), +(S + (r + 0.5) * STEP).toFixed(3)])).flat().filter(cityAt);

/** Pontos com registro do estado todo dentro de um retângulo, menos os das cidades em `skip`. */
export const pointsIn = (bbox, skip) => cities.filter((c) => !skip.includes(c.id)).flatMap((c) => curated[c.id]?.floodPoints || floodPoints[c.id] || []).filter((p) => inBbox(p.coords, bbox));

/** Cidades sem nenhum lugar com registro: ali o silêncio do app não quer dizer rua seca. Rodovia (ARTESP) não conta: nada diz das ruas. */
export const hasFloodData = (id) => (curated[id]?.floodPoints || floodPoints[id] || []).some((p) => !p.id.startsWith('art-'));
export const idOfIbge = (ibge) => cities.find((c) => c.ibge === Number(ibge))?.id;
/** Cotas oficiais dos rios (npm run bake:rivers). */
export const riverLevels = readJson('cotas.json', {});
export const cityName = (id) => cities.find((c) => c.id === id)?.name;

/** Centro + zonas a meio caminho da divisa, só quando caem dentro do município e longe do centro. */
export function zonesOf({ center: [lon, lat], bbox: [w, s, e, n], polys }) {
  const dirs = [['norte', 'Zona Norte', [lon, (lat + n) / 2]], ['sul', 'Zona Sul', [lon, (lat + s) / 2]], ['leste', 'Zona Leste', [(lon + e) / 2, lat]], ['oeste', 'Zona Oeste', [(lon + w) / 2, lat]]];
  return [{ id: 'centro', name: 'Centro', coords: [lon, lat] }, ...dirs
    .map(([id, name, coords]) => ({ id, name, coords: coords.map((x) => +x.toFixed(4)) }))
    .filter((z) => haversine([lon, lat], z.coords) > 5000 && inPolygons(z.coords, polys))];
}

function build(c) {
  const zones = zonesOf(c);
  const nearest = (coords) => zones.reduce((a, b) => (haversine(b.coords, coords) < haversine(a.coords, coords) ? b : a)).id;
  return {
    ...santos,
    id: c.id, name: c.name, ibge: c.ibge, center: c.center, zoom: 12.5, bbox: c.bbox, zones,
    tide: COAST.has(c.id) ? { coords: c.center } : null,
    // pluviômetros da cidade e dos vizinhos a até 30 km: chuva medida ao redor também conta
    cemaden: { ...santos.cemaden, ibge: cities.filter((x) => haversine(x.center, c.center) <= 30_000).map((x) => x.ibge) },
    floodPoints: (floodPoints[c.id] || []).map((p) => ({ ...p, zone: nearest(p.coords) })),
    ...curated[c.id],
    stations,
  };
}

export function getRegion(id) {
  if (!built.has(id)) {
    const c = cities.find((x) => x.id === id);
    if (!c) return null;
    built.set(id, build(c));
  }
  return built.get(id);
}

/** Versão pública (sem dados internos) para o front */
export function publicRegion(r) {
  const { id, name, uf, center, zoom, bbox, zones, rainGrid, floodPoints: points } = r;
  const floodZones = Object.fromEntries(points.filter((p) => p.poly).map((p) => [p.id, p.poly]));
  return { id, name, uf, center, zoom, bbox, zones, rainGrid, floodZones };
}

loadNews();
