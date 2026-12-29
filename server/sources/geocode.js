import { fetchJson, SourceError } from '../lib/http.js';
import { haversine } from '../lib/geo.js';
import { companies } from './companies.js';
import { toldPlaces, withoutClosed } from './poi.js';
import { cityAt, cityList, getRegion, stateBbox } from '../regions/index.js';

// Busca e endereço reverso pelo Photon (Komoot), sobre o OpenStreetMap. Sem chave.
// Limite: uso justo do servidor público (sem número fixo; não martelar). Por isso a busca
// tem debounce no cliente e cache de 24 h no servidor. Se ele cai, Enter ou "Buscar" usa o Nominatim.

const KIND = {
  'shop=mall': ['Shopping', 'shop'], 'amenity=hospital': ['Hospital', 'health'], 'amenity=clinic': ['Clínica', 'health'],
  'amenity=school': ['Escola', 'school'], 'amenity=university': ['Faculdade', 'school'], 'amenity=college': ['Faculdade', 'school'],
  'amenity=kindergarten': ['Escola', 'school'], 'amenity=pharmacy': ['Farmácia', 'health'], 'amenity=restaurant': ['Restaurante', 'food'],
  'amenity=cafe': ['Café', 'food'], 'amenity=fast_food': ['Lanchonete', 'food'], 'amenity=bar': ['Bar', 'food'],
  'shop=bakery': ['Padaria', 'food'], 'shop=supermarket': ['Mercado', 'shop'], 'amenity=bank': ['Banco', 'shop'],
  'amenity=place_of_worship': ['Igreja', 'place'], 'tourism=hotel': ['Hotel', 'place'], 'tourism=museum': ['Museu', 'place'],
  'natural=beach': ['Praia', 'beach'], 'leisure=park': ['Parque', 'park'], 'amenity=bus_station': ['Rodoviária', 'place'],
  'railway=station': ['Estação', 'place'], 'amenity=ferry_terminal': ['Balsa', 'place'], 'office=estate_agent': ['Imobiliária', 'shop'],
};

const kindOf = (p) => {
  const k = KIND[`${p.osm_key}=${p.osm_value}`];
  if (k) return { label: k[0], icon: k[1] };
  if (p.type === 'street' || p.osm_key === 'highway') return { label: 'Rua', icon: 'road' };
  if (['district', 'locality', 'city'].includes(p.type) || p.osm_key === 'place') return { label: 'Bairro', icon: 'area' };
  if (p.housenumber && !p.name) return { label: 'Endereço', icon: 'pin' };
  if (p.osm_key === 'shop') return { label: 'Comércio', icon: 'shop' };
  if (p.osm_key === 'amenity' || p.osm_key === 'tourism' || p.osm_key === 'leisure') return { label: 'Lugar', icon: 'place' };
  return { label: 'Lugar', icon: 'pin' };
};

const street = (p) => (p.street ? [p.street, p.housenumber].filter(Boolean).join(', ') : '');
const area = (p) => p.district || p.locality || p.city;
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ'’]/g, '').toLowerCase();

/** Número da porta digitado ("Rua X 300", "Rua X, 300", "300 Rua X"). */
export function houseNumberOf(q) {
  const t = String(q).trim();
  const m = t.match(/,\s*(?:n[º°o.]*\s*)?(\d{1,5})\b/i) || t.match(/\s(\d{1,5})[a-z]?$/i) || t.match(/^(\d{1,5})\s+[a-z]/i);
  return m ? m[1] : null;
}

/** Tira do endereço colado o que confunde a busca: CEP (o começo dele parecia número da casa), sigla do estado e país. */
export const cleanAddress = (q) => String(q).replace(/\b\d{5}-?\d{3}\b/g, '').replace(/([,\-–/]\s*)(SP|Brasil|Brazil)\s*(?=$|[,\-–/])/gi, '$1').replace(/[\s,\-–/]+$/, '').replace(/\s+/g, ' ').trim();

/** Cidade escrita depois da rua ("Rua X, 10 - Bairro, São Paulo"): vale mais que a proximidade. */
export function cityInAddress(q) {
  const parts = q.split(/\s[-–]\s|[,/]/).slice(1).map((s) => fold(s).trim());
  return cityList.findLast((c) => parts.includes(fold(c.name)))?.id ?? null;
}

/**
 * Converte um resultado do Photon no formato do app.
 * Rua: o Photon devolve cada trecho da rua com um ponto que costuma ser a ponta do trecho.
 * Usamos o centro do trecho (meio do retângulo do trecho, que cai sobre a rua quando ela é reta).
 */
export function toPlace(f, wantedNumber, cityName = 'Santos') {
  const p = f.properties || {};
  const kind = kindOf(p);
  let coords = f.geometry.coordinates;
  if (kind.icon === 'road' && Array.isArray(p.extent) && p.extent.length === 4) {
    const [w, n, e, s] = p.extent;
    coords = [(w + e) / 2, (n + s) / 2];
  }
  const isStreet = kind.icon === 'road';
  const title = isStreet ? p.name : p.name || street(p) || 'Local sem nome';
  const addr = p.name && !isStreet ? street(p) : '';
  const other = p.city && fold(p.city) !== fold(cityName) ? p.city : null; // outra cidade do estado
  const subtitle = [addr, area(p) === p.city ? null : area(p), other].filter(Boolean).join(' · ');
  // número pedido mas não existe no mapa aberto: avisa e leva ao meio do trecho
  const exact = !wantedNumber || String(p.housenumber || '') === wantedNumber;
  const note = wantedNumber && !exact ? `Número ${wantedNumber} não está no mapa aberto. Vamos até o trecho da rua.` : null;
  return {
    id: `${p.osm_type}${p.osm_id}`,
    title, subtitle, kind: kind.label, icon: kind.icon, note, exact,
    coords: coords.map((n) => +n.toFixed(6)),
  };
}

/** Destinos que muita gente procura sobem um pouco ("praia" também sugere o Praiamar Shopping). */
const BIG = new Set(['Shopping', 'Hospital', 'Rodoviária', 'Estação']);

/** Perto primeiro, sem perder a relevância do Photon. Passou de 30 km, a distância para de pesar ("avenida paulista" vista de Santos). */
export function rankNear(list, at, q = '') {
  const words = fold(q).split(/\W+/).filter((w) => w.length > 2 && !/^\d+$/.test(w));
  const loose = (x) => !words.every((w) => fold(houseNumberOf(q) ? x.title : `${x.title} ${x.subtitle}`).includes(w)); // o Photon também devolve nomes só parecidos
  return list.map((x, i) => { const km = haversine(at, x.coords) / 1000; return { x: { ...x, km: +km.toFixed(1) }, cost: i / 4 + Math.min(km, 30) + (loose(x) ? 40 : 0) + (x.kind === 'Empresa' && !fold(x.title).startsWith(words[0]) ? 10 : 0) - (BIG.has(x.kind) ? 3 : 0) - (x.exact && houseNumberOf(q) ? 20 : 0) }; })
    .sort((a, b) => a.cost - b.cost).map(({ x }) => x);
}

/** O nome exato de um município vem antes de ruas e bairros com o mesmo nome. */
export function cityNamed(q) {
  const c = cityList.find((x) => fold(x.name) === fold(q).trim());
  return c && { id: `cidade-${c.id}`, title: c.name, subtitle: 'Centro da cidade', kind: 'Cidade', icon: 'area', note: null, exact: true, coords: getRegion(c.id).center };
}

/** Resultado do Nominatim no formato do Photon, para passar pelo mesmo toPlace. */
export function fromNominatim(x) {
  const a = x.address || {};
  const [s, n, w, e] = (x.boundingbox || []).map(Number);
  return {
    geometry: { type: 'Point', coordinates: [+x.lon, +x.lat] },
    properties: {
      osm_type: String(x.osm_type || '')[0]?.toUpperCase(), osm_id: x.osm_id, osm_key: x.category, osm_value: x.type, name: x.name || undefined,
      type: x.category === 'highway' ? 'street' : undefined, street: a.road, housenumber: a.house_number,
      district: a.suburb || a.neighbourhood, city: a.city || a.town || a.municipality || a.village,
      extent: x.boundingbox ? [w, n, e, s] : undefined,
    },
  };
}

let photonOff = 0; // caiu: por 5 min nem tenta, para a pessoa não esperar o tempo esgotar a cada letra
let free = 0; // próximo instante livre: o Nominatim aceita 1 pedido por segundo e proíbe sugestão enquanto digita
async function nominatim(q, at) {
  const [lon, lat] = at;
  const [street, ...rest] = q.split(/\s[-–]\s|,/).map((s) => s.trim());
  // endereço completo falhou (bairro escrito de outro jeito): tenta só rua e cidade
  const named = cityInAddress(q);
  const short = named ? `${street.replace(/\bXV\b/i, 'Quinze')}, ${rest.at(-1)}` : null;
  for (const [text, d, bounded] of [[q, 0.2, 1], [q, 0.2, 0], ...(short ? [[short, 0.2, 0]] : [])]) {
    const wait = Math.max(0, free - Date.now());
    free = Math.max(free, Date.now()) + 1100;
    await new Promise((ok) => setTimeout(ok, wait));
    const r = await fetchJson('Nominatim', `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(text)}&format=jsonv2&addressdetails=1&limit=20&countrycodes=br&accept-language=pt-BR` +
      `&viewbox=${lon - d},${lat + d},${lon + d},${lat - d}&bounded=${bounded}`, { timeoutMs: 6000, retries: 0 });
    // resultado em outro estado não serve: segue para a próxima tentativa
    const features = r.map(fromNominatim).filter((x) => { const c = cityAt(x.geometry.coordinates); return c && (!named || c === named); });
    if (features.length) return { features };
  }
  return { features: [] };
}

/** O que perguntar ao Photon: o texto e, se tiver número da casa, também sem ele (com número ele só traz ruas que o têm no mapa). */
export function photonUrls(typed, at) {
  const q = cleanAddress(typed) || typed;
  const named = cityInAddress(q);
  const [minLon, minLat, maxLon, maxLat] = stateBbox;
  const [lon, lat] = named ? getRegion(named).center : at;
  const num = houseNumberOf(q);
  return [q, num && q.replace(new RegExp(`,?\\s*(n[º°o.]*\\s*)?\\b${num}\\b`, 'i'), '')].filter(Boolean).map((text) =>
    `https://photon.komoot.io/api/?q=${encodeURIComponent(text)}&limit=20&lat=${lat}&lon=${lon}&location_bias_scale=0.1&zoom=14` +
    `&bbox=${minLon},${minLat},${maxLon},${maxLat}&lang=default`);
}

/**
 * `asked`: a pessoa pediu a busca (não é sugestão ao digitar), então o Nominatim pode cobrir uma falha do Photon.
 * `found`: respostas do Photon que o aparelho já buscou, na ordem de photonUrls.
 */
export async function geocode(region, typed, at = region.center, asked = false, found = null) {
  const q = cleanAddress(typed) || typed;
  const named = cityInAddress(q);
  const num = houseNumberOf(q);
  const ask = async (url) => {
    if (Date.now() < photonOff) throw new SourceError('Photon', 'fora do ar há pouco');
    try { return await fetchJson('Photon', url, { timeoutMs: 5000, retries: 0 }); } catch (e) { photonOff = Date.now() + 5 * 60_000; throw e; }
  };
  const [full, noNumber] = photonUrls(typed, at);
  const [r, street] = found || await Promise.all([asked ? ask(full).catch(() => nominatim(q, named ? getRegion(named).center : at)) : ask(full), noNumber ? ask(noNumber).catch(() => null) : null]);
  const seen = new Set();
  const list = [...(r?.features || []), ...(street?.features || [])]
    .filter((f) => f?.geometry?.type === 'Point' && cityAt(f.geometry.coordinates))
    .map((f) => toPlace(f, num, region.name))
    // mesma rua em vários trechos no mesmo bairro vira um resultado só
    .filter((x) => { const k = fold(`${x.title}|${x.subtitle}`); return seen.has(k) ? false : seen.add(k); });
  // o mapa aberto vem antes; a mesma empresa nas duas bases aparece uma vez
  const more = num ? [] : companies(q, at).filter((c) => !list.some((x) => fold(x.title) === fold(c.title) && haversine(x.coords, c.coords) < 150));
  const city = cityNamed(q);
  const ranked = rankNear([...toldPlaces(q), ...withoutClosed([...list, ...more], (x) => x.title)], at, q);
  const inCity = named ? ranked.filter((x) => cityAt(x.coords) === named) : [];
  return [...(city ? rankNear([city], at) : []), ...inCity, ...ranked.filter((x) => !inCity.includes(x))].slice(0, 12);
}

export const reverseUrl = ([lon, lat]) => `https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}&limit=6&radius=0.08&lang=default`;
/** Nome do lugar num ponto do mapa ou do GPS. */
export const reverse = async (at) => nameOf(await fetchJson('Photon', reverseUrl(at), { timeoutMs: 6000, retries: 1 }));
export function nameOf(r) {
  const fs = (r.features || []).filter((f) => f?.properties?.type !== 'postcode' && f?.properties?.osm_value !== 'postcode');
  // ponto tocado: o nome é a rua (com número, se o mapa tiver); um lugar colado ao ponto vira "perto de"
  const st = fs.find((f) => f.properties.type === 'street') || fs.find((f) => f.properties.street);
  const poi = fs.find((f) => f.properties.name && f.properties.type === 'house');
  if (!st && !poi) return null;
  const sp = st?.properties;
  const title = sp ? (sp.type === 'street' ? sp.name : street(sp)) : poi.properties.name;
  const near = poi && sp ? `perto de ${poi.properties.name}` : null;
  return { title, subtitle: [near, area((sp || poi.properties))].filter(Boolean).join(' · ') };
}
