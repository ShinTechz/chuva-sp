import { fetchJson } from '../lib/http.js';
import { inBbox } from '../lib/geo.js';

// Busca e endereço reverso pelo Photon (Komoot), sobre o OpenStreetMap. Sem chave.
// Limite: uso justo do servidor público (sem número fixo; não martelar). Por isso a busca
// tem debounce no cliente e cache de 24 h no servidor.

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

const street = (p) => [p.street, p.housenumber].filter(Boolean).join(', ');
const area = (p) => p.district || p.locality || p.city;
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Número da porta digitado ("Rua X 300", "Rua X, 300", "300 Rua X"). */
export function houseNumberOf(q) {
  const t = String(q).trim();
  const m = t.match(/,\s*(?:n[º°o.]*\s*)?(\d{1,5})\b/i) || t.match(/\s(\d{1,5})[a-z]?$/i) || t.match(/^(\d{1,5})\s+[a-z]/i);
  return m ? m[1] : null;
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
  const other = p.city && fold(p.city) !== fold(cityName) ? p.city : null; // outra cidade da Baixada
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

export async function geocode(region, q) {
  const [minLon, minLat, maxLon, maxLat] = region.bbox;
  const [lon, lat] = region.center;
  const num = houseNumberOf(q);
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=12&lat=${lat}&lon=${lon}&location_bias_scale=0.4` +
    `&bbox=${minLon},${minLat},${maxLon},${maxLat}&lang=default`;
  const r = await fetchJson('Photon', url, { timeoutMs: 8000, retries: 1 });
  const seen = new Set();
  const list = (r.features || [])
    .filter((f) => f?.geometry?.type === 'Point' && inBbox(f.geometry.coordinates, region.bbox))
    .map((f) => toPlace(f, num, region.name))
    // mesma rua em vários trechos no mesmo bairro vira um resultado só
    .filter((x) => { const k = fold(`${x.title}|${x.subtitle}`); return seen.has(k) ? false : seen.add(k); });
  // endereço exato primeiro
  list.sort((a, b) => Number(b.exact && !!num) - Number(a.exact && !!num));
  return list.slice(0, 7);
}

/** Nome do lugar num ponto do mapa ou do GPS. */
export async function reverse(region, [lon, lat]) {
  const url = `https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}&limit=6&radius=0.08&lang=default`;
  const r = await fetchJson('Photon', url, { timeoutMs: 6000, retries: 1 });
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
