import { circle } from '../lib/geo.js';
import { computeHazardStreets } from './hazardStreets.js';
import { installImages } from './images.js';
import { poiLayer } from './poi.js';

// Camadas do mapa: criadas uma vez por estilo (installLayers) e preenchidas a cada mudança (fillLayers).
export const EMPTY = { type: 'FeatureCollection', features: [] };
export const fc = (features) => ({ type: 'FeatureCollection', features });
export const pt = (coords, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: coords } });
export const lineFc = (coords) => (coords?.length > 1 ? fc([{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } }]) : EMPTY);
/** Os primeiros `t` (0 a 1) de uma linha. */
export const upTo = (coords, t) => coords?.slice(0, Math.max(2, Math.ceil(coords.length * t)));


const SOURCES = ['values-far', 'values-near', 'flood-zones', 'me-area', 'seek', 'seek-head', 'hazard-streets', 'hazard-points', 'gauges', 'reports', 'route-other', 'route-best', 'route-hazards', 'route-tail', 'endpoints', 'poi'];

export function installLayers(map, t) {
  installImages(map, t);
  for (const id of SOURCES) if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: EMPTY });
  const before = 'road-label';
  map.addLayer(poiLayer(t), 'place-label');

  // valores das zonas, como no mapa da TV; no estado os nomes têm prioridade, na cidade eles desviam dos valores
  for (const [id, range, under] of [['values-far', FAR, 'place-label'], ['values-near', { minzoom: 9, maxzoom: 13.5 }]]) {
    map.addLayer({ id, type: 'symbol', source: id, ...range, layout: {
      'text-field': ['get', 'text'], 'text-font': ['Noto Sans Bold'], 'text-size': 15, 'text-padding': 30, 'symbol-sort-key': ['get', 'sort'] },
      paint: { 'text-color': t.labelStrong, 'text-halo-color': t.halo, 'text-halo-width': 2 } }, under);
  }

  // áreas de risco com o contorno oficial: aqua quando só há registro, âmbar quando podem alagar
  const byStatus = (normal, risk, flood) => ['match', ['get', 'status'], 'alagado', flood, 'risco', risk, normal];
  map.addLayer({ id: 'flood-zones', type: 'fill', source: 'flood-zones', minzoom: 9, paint: { 'fill-color': byStatus(t.known, t.risk, t.flood), 'fill-opacity': byStatus(0.3, 0.42, 0.5) } }, before);
  map.addLayer({ id: 'flood-zones-line', type: 'line', source: 'flood-zones', minzoom: 11, paint: { 'line-color': byStatus(t.known, t.risk, t.flood), 'line-width': byStatus(2, 2, 3) } }, before);

  // ruas: risco = âmbar cheio com traço escuro no meio; alagado = azul elétrico com hachura.
  // Nunca depende só de cor: o padrão interno muda junto.
  const w = (a, b) => ['interpolate', ['linear'], ['zoom'], 12, a, 16, b];
  // já alagou, sem alerta: rua pintada em aqua, com contorno escuro
  const known = (a, b, c) => ['interpolate', ['linear'], ['zoom'], 10, a, 13, b, 16, c];
  map.addLayer({ id: 'hazard-known-casing', type: 'line', source: 'hazard-streets', minzoom: 10, filter: ['==', ['get', 'status'], 'normal'],
    layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': t.knownCasing, 'line-width': known(5, 10, 21) } }, before);
  map.addLayer({ id: 'hazard-known', type: 'line', source: 'hazard-streets', minzoom: 10, filter: ['==', ['get', 'status'], 'normal'],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': t.known, 'line-width': known(3, 7, 16) } }, before);
  map.addLayer({ id: 'hazard-risk', type: 'line', source: 'hazard-streets', filter: ['==', ['get', 'status'], 'risco'],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': t.risk, 'line-opacity': 0.9, 'line-width': w(5, 14) } }, before);
  map.addLayer({ id: 'hazard-risk-dash', type: 'line', source: 'hazard-streets', filter: ['==', ['get', 'status'], 'risco'], minzoom: 13,
    layout: { 'line-cap': 'butt', 'line-join': 'round' },
    paint: { 'line-color': t.riskInk, 'line-width': w(1, 2.5), 'line-dasharray': [2, 2] } }, before);
  map.addLayer({ id: 'hazard-flood-casing', type: 'line', source: 'hazard-streets', filter: ['==', ['get', 'status'], 'alagado'],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': t.flood, 'line-width': w(6, 16) } }, before);
  map.addLayer({ id: 'hazard-flood', type: 'line', source: 'hazard-streets', filter: ['==', ['get', 'status'], 'alagado'],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-pattern': 'hatch-flood', 'line-width': w(4, 12) } }, before);

  const routeLine = (id, color, w, extra = {}) => ({ id, type: 'line', source: id.replace(/-casing$/, ''), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': w, ...extra } });
  map.addLayer(routeLine('route-other-casing', t.routeCasing, 10));
  map.addLayer(routeLine('route-other', t.routeOther, 6));
  map.addLayer(routeLine('route-best-casing', t.routeCasing, 12));
  map.addLayer(routeLine('route-best', t.route, 7));
  // últimos metros a pé: da rua (onde o carro para) até a porta do lugar
  // lugares com registro de alagamento no caminho, visíveis em qualquer zoom
  // de longe o trecho some na rota inteira: bolinha. De perto: a rua pintada por cima do traçado
  map.addLayer({ id: 'route-hazard-casing', type: 'line', source: 'route-hazards', minzoom: 13, filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': t.knownCasing, 'line-width': w(12, 20) } });
  map.addLayer({ id: 'route-hazard-lines', type: 'line', source: 'route-hazards', minzoom: 13, filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': byStatus(t.known, t.risk, t.flood), 'line-width': w(8, 15) } });
  map.addLayer({ id: 'route-hazards', type: 'circle', source: 'route-hazards', maxzoom: 13, filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': byStatus(5, 8, 9), 'circle-color': byStatus(t.known, t.risk, t.flood), 'circle-stroke-color': byStatus(t.knownCasing, '#FFFFFF', '#FFFFFF'), 'circle-stroke-width': 2 } });
  map.addLayer({ id: 'route-tail', type: 'line', source: 'route-tail', layout: { 'line-cap': 'round' }, paint: { 'line-color': t.route, 'line-width': 3, 'line-dasharray': [0.5, 2] } });

  map.addLayer({ id: 'seek', type: 'line', source: 'seek', layout: { 'line-cap': 'round' }, paint: { 'line-color': t.route, 'line-width': 3, 'line-opacity': 0.45, 'line-dasharray': [0.5, 2.5] } });
  map.addLayer({ id: 'seek-head', type: 'line', source: 'seek-head', layout: { 'line-cap': 'round' }, paint: { 'line-color': t.route, 'line-width': 6 } });
  // margem de erro do GPS
  map.addLayer({ id: 'me-area', type: 'fill', source: 'me-area', paint: { 'fill-color': '#2F80ED', 'fill-opacity': 0.14, 'fill-outline-color': '#2F80ED' } });

  map.addLayer({ id: 'gauges', type: 'circle', source: 'gauges', paint: {
    'circle-radius': ['interpolate', ['linear'], ['get', 'h1'], 0, 5, 5, 8, 20, 12],
    'circle-color': ['case', ['>', ['get', 'h1'], 0], '#62B6CB', t.pointFill],
    'circle-stroke-color': '#62B6CB', 'circle-stroke-width': 2 } });
  map.addLayer({ id: 'gauges-label', type: 'symbol', source: 'gauges', minzoom: 12.5, layout: {
    'text-field': ['concat', ['number-format', ['get', 'h1'], { locale: 'pt-BR', 'max-fraction-digits': 1 }], ' mm em 1 h'],
    'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-offset': [0, 1.4], 'text-anchor': 'top' },
    paint: { 'text-color': t.labelStrong, 'text-halo-color': t.halo, 'text-halo-width': 1.8 } });

  // já alagou, sem alerta e sem rua nem área desenhada (raro): bolinha discreta, para o registro não ficar invisível
  map.addLayer({ id: 'hazard-quiet', type: 'circle', source: 'hazard-points', minzoom: 11, filter: ['all', ['==', ['get', 'status'], 'normal'], ['!', ['get', 'drawn']]], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 3, 15, 7], 'circle-color': t.known, 'circle-stroke-color': t.knownCasing, 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 11, 1, 15, 2] } });
  // ícone só de perto: de longe a rua pintada já conta a história
  map.addLayer({ id: 'hazard-points', type: 'symbol', source: 'hazard-points', minzoom: 14, filter: ['!=', ['get', 'status'], 'normal'], layout: {
    'icon-image': ['concat', 'hz-', ['get', 'status']], 'icon-allow-overlap': true,
    'icon-size': ['interpolate', ['linear'], ['zoom'], 14, 0.7, 16, 1],
    'symbol-sort-key': ['match', ['get', 'status'], 'alagado', 0, 1] } });
  map.addLayer({ id: 'reports', type: 'symbol', source: 'reports', layout: { 'icon-image': ['concat', 'rp-', ['get', 'water']], 'icon-allow-overlap': true } });
  map.addLayer({ id: 'endpoints', type: 'circle', source: 'endpoints', paint: {
    'circle-radius': ['match', ['get', 'role'], 'to', 9, 'me', 7, 7], 'circle-color': ['match', ['get', 'role'], 'to', t.route, 'me', '#2F80ED', t.pointFill],
    'circle-stroke-color': ['match', ['get', 'role'], 'from', t.route, '#FFFFFF'], 'circle-stroke-width': 3 } });
}

/** Zonas de chuva e calor como imagem georreferenciada, abaixo das ruas. */
function setZone(map, id, field, range) {
  const src = map.getSource(id);
  if (!field) { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none'); return; }
  if (src) src.updateImage(field);
  else {
    map.addSource(id, { type: 'image', ...field });
    map.addLayer({ id, type: 'raster', source: id, ...range, paint: { 'raster-resampling': 'linear', 'raster-fade-duration': 0 } },
      map.getLayer('road-casing') ? 'road-casing' : undefined);
  }
  map.setLayoutProperty(id, 'visibility', 'visible');
}
const FAR = { maxzoom: 9 }, CLOSE = { minzoom: 9 };

/** Põe os dados nas camadas. `drawn`: quanto da rota já aparece (0 a 1). */
export function fillLayers(map, d, drawn) {
  const L = d.layers;
  const hz = L.hazards ? d.hazards || [] : [];
  const set = (id, v) => map.getSource(id)?.setData(v);
  map.setLayoutProperty('poi', 'visibility', L.poi ? 'visible' : 'none');
  setZone(map, 'zones-far', d.farZones, FAR);
  setZone(map, 'zones-near', d.nearZones, CLOSE);
  ['values-far', 'values-near'].forEach((id, i) => set(id, fc(d.values[i].map((v) => pt(v.coords, { text: v.text, sort: v.sort })))));
  set('flood-zones', fc(hz.filter((h) => d.outlines[h.id]).map((h) => ({ type: 'Feature', properties: { id: h.id, status: h.status }, geometry: { type: 'MultiPolygon', coordinates: d.outlines[h.id] } }))));
  set('hazard-points', fc(hz.map((h) => pt(h.coords, { id: h.id, status: h.status, drawn: !!(d.outlines[h.id] || h.line) }))));
  set('hazard-streets', computeHazardStreets(map, hz.filter((h) => !d.outlines[h.id])));
  set('gauges', fc(L.gauges ? (d.gauges || []).filter((s) => s.online && s.coords).map((s) => pt(s.coords, { id: s.id, name: s.name, h1: s.acc.h1 ?? 0, h24: s.acc.h24 ?? -1, at: s.lastReadingAt, owner: s.owner, approx: !!s.approx })) : []));
  set('reports', fc(L.reports ? (d.reports || []).map((r) => pt([r.lon, r.lat], { id: r.id, water: r.water, rain: r.rain, createdAt: r.createdAt, expiresAt: r.expiresAt, still: r.still || 0 })) : []));
  const best = d.route?.routes[d.choice];
  // de todas as rotas mostradas: é o que explica por que uma foi preferida
  const on = new Set((d.route?.routes || []).flatMap((r) => [...(r.hazards || []), ...(r.known || [])]));
  set('route-hazards', fc((d.route?.hazards || []).filter((h) => on.has(h.id)).flatMap((h) => { const p = { id: h.id, status: h.status }; return [pt(h.coords, p), ...(h.line ? [{ type: 'Feature', properties: p, geometry: { type: 'MultiLineString', coordinates: h.line } }] : [])]; })));
  set('route-best', lineFc(upTo(best?.coords, drawn)));
  const tail = [];
  if (best?.coords?.length && d.to) tail.push([best.coords[best.coords.length - 1], d.to.coords]);
  if (best?.coords?.length && d.from) tail.push([d.from.coords, best.coords[0]]);
  set('route-tail', fc(tail.map((c) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: c } }))));
  set('route-other', fc((d.route?.routes || []).flatMap((r, i) => (i === d.choice ? [] : [{ type: 'Feature', properties: { i }, geometry: { type: 'LineString', coordinates: r.coords } }]))));
  set('me-area', d.me?.accuracy > 30 && d.me.accuracy <= 150 ? fc([{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [circle(d.me.coords, d.me.accuracy)] } }]) : EMPTY);
  set('endpoints', fc([d.me && !(d.me.accuracy > 150) && pt(d.me.coords, { role: 'me' }), d.from && pt(d.from.coords, { role: 'from' }), d.to && pt(d.to.coords, { role: 'to' })].filter(Boolean)));
}
