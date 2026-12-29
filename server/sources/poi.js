import { readFileSync } from 'node:fs';
import { fetchJson } from '../lib/http.js';
import { haversine } from '../lib/geo.js';

// Comércios do OpenStreetMap com a data da última edição, que os tiles não trazem.
// Nenhuma base aberta garante que a loja ainda existe: o Overture (dez/2026) também listava os fechados que o usuário apontou.
const FRESH_MS = 365 * 24 * 3600_000;
/** Correções de quem conhece o lugar: valem mais que o mapa aberto. */
const FIXES = JSON.parse(readFileSync(new URL('../regions/place-fixes.json', import.meta.url), 'utf8'));
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const fixOf = (name, coords) => FIXES.find((f) => fold(name).includes(f.match) && haversine(f.coords, coords) < 60);

/** Tira da lista o que alguém avisou que fechou ou mudou de nome. */
export const withoutClosed = (list, nameOf = (x) => x.name) => list.filter((x) => !fixOf(nameOf(x), x.coords));

/** Lugares informados por quem os conhece, no formato da busca. */
export const toldPlaces = (q) => FIXES.filter((f) => f.now?.address && fold(f.now.name).startsWith(fold(q).trim()))
  .map((f) => ({ id: `fix-${f.match}`, title: f.now.name, subtitle: f.now.address, kind: 'Empresa', icon: 'shop', note: null, exact: true, coords: f.coords }));

const AMENITY = {
  restaurant: 'restaurante', fast_food: 'restaurante', food_court: 'restaurante', cafe: 'cafe', ice_cream: 'cafe', bar: 'bar', pub: 'bar', nightclub: 'bar',
  pharmacy: 'farmacia', hospital: 'saude', clinic: 'saude', doctors: 'saude', dentist: 'saude', bank: 'banco', fuel: 'posto',
  school: 'escola', kindergarten: 'escola', college: 'escola', university: 'escola', library: 'escola', place_of_worship: 'igreja',
  cinema: 'lazer', theatre: 'lazer', arts_centre: 'lazer', police: 'servico', fire_station: 'servico', post_office: 'servico', townhall: 'servico', bus_station: 'servico', ferry_terminal: 'servico',
};
const SHOP = { supermarket: 'mercado', convenience: 'mercado', greengrocer: 'mercado', butcher: 'mercado', bakery: 'padaria', pastry: 'padaria', hairdresser: 'beleza', beauty: 'beleza', chemist: 'farmacia' };
const OTHER = { hotel: 'hotel', hostel: 'hotel', guest_house: 'hotel', museum: 'lazer', attraction: 'lazer', aquarium: 'lazer', zoo: 'lazer', park: 'parque', garden: 'parque', sports_centre: 'lazer', stadium: 'lazer' };
// prédio público, escola, igreja, parque e hospital quase não mudam: a idade da edição não os esconde
const LASTING = /^(hospital|school|university|library|place_of_worship|police|fire_station|post_office|townhall|bus_station|ferry_terminal|theatre|museum|aquarium|zoo|park|garden|stadium)$/;

export function toPois(elements, now = Date.now()) {
  const list = elements.map((e) => {
    const t = e.tags || {}, c = e.center || e;
    const kind = AMENITY[t.amenity] || (t.shop && !/^(vacant|no)$/.test(t.shop) && (SHOP[t.shop] || 'loja')) || OTHER[t.tourism] || OTHER[t.leisure];
    const lasting = [t.amenity, t.tourism, t.leisure].some((v) => LASTING.test(v || ''));
    const seen = [e.timestamp, t.check_date].filter(Boolean).sort().at(-1)?.slice(0, 10);
    if (!kind || !t.name || !seen || !Number.isFinite(c.lon) || (!lasting && now - Date.parse(seen) > FRESH_MS)) return null;
    return { id: `${e.type}${e.id}`, name: t.name, kind, seen, coords: [+c.lon.toFixed(6), +c.lat.toFixed(6)] };
  }).filter(Boolean);
  return withoutClosed(list);
}

const lonOf = (x, n) => (x / n) * 360 - 180;
const latOf = (y, n) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
export const POI_Z = 13;

let queue = Promise.resolve(); // o Overpass público aceita poucos pedidos ao mesmo tempo
export function getPois(x, y) {
  const n = 2 ** POI_Z;
  const [w, e, no, s] = [lonOf(x, n), lonOf(x + 1, n), latOf(y, n), latOf(y + 1, n)];
  const since = new Date(Date.now() - FRESH_MS).toISOString().slice(0, 19) + 'Z';
  const data = `[out:json][timeout:20][bbox:${s},${w},${no},${e}];(` +
    `nwr["name"][~"^(shop|amenity|tourism)$"~"."](newer:"${since}");nwr["name"]["check_date"][~"^(shop|amenity|tourism)$"~"."];` +
    'nwr["name"]["amenity"~"^(hospital|school|university|library|place_of_worship|police|fire_station|post_office|townhall|bus_station|ferry_terminal|theatre)$"];' +
    'nwr["name"]["tourism"~"^(museum|aquarium|zoo)$"];nwr["name"]["leisure"~"^(park|garden|stadium)$"];);out meta center;';
  const run = queue.then(async () => {
    const r = await fetchJson('OpenStreetMap (comércios)', 'https://overpass-api.de/api/interpreter', { method: 'POST', body: new URLSearchParams({ data }).toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' }, timeoutMs: 25_000, retries: 1 });
    const list = toPois(r.elements || []);
    for (const f of FIXES) if (f.now && f.coords[0] >= w && f.coords[0] < e && f.coords[1] >= s && f.coords[1] < no) list.push({ id: `fix-${f.match}`, ...f.now, seen: f.saidAt, told: true, coords: f.coords });
    return list;
  });
  queue = run.catch(() => {});
  return run;
}
