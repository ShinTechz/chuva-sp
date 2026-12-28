import { useEffect, useMemo, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { baseStyle } from './style.js';
import { THEMES } from './palette.js';
import { installImages } from './images.js';
import { computeHazardStreets } from './hazardStreets.js';
import { renderZones, zoneValues, fieldPoints, sampleField, zoneLevel, RAIN_ZONE, HEAT_ZONE } from './zoneField.js';
import { poiLayer, POI, POI_ZOOM, tilesIn } from './poi.js';
import { api } from '../lib/api.js';
import { circle } from '../lib/geo.js';
import { WATER_LABEL, RAIN_LABEL, relTime, updated, minutes, historyText, riskShort } from '../lib/format.js';

const EMPTY = { type: 'FeatureCollection', features: [] };
const fc = (features) => ({ type: 'FeatureCollection', features });
const pt = (coords, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: coords } });
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// estado de São Paulo com folga
const STATE_BOUNDS = [[-54.5, -26.5], [-42.8, -18.6]];
/** Arco entre dois pontos, só para a espera da rota (não é um caminho). */
const arc = ([x1, y1], [x2, y2], n = 48) => {
  const cx = (x1 + x2) / 2 - (y2 - y1) * 0.18, cy = (y1 + y2) / 2 + (x2 - x1) * 0.18;
  return Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [u * u * x1 + 2 * u * t * cx + t * t * x2, u * u * y1 + 2 * u * t * cy + t * t * y2]; });
};
const lineFc = (coords) => (coords?.length > 1 ? fc([{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } }]) : EMPTY);
/** Os primeiros `t` (0 a 1) de uma linha. */
const upTo = (coords, t) => coords?.slice(0, Math.max(2, Math.ceil(coords.length * t)));

const SOURCES = ['values-far', 'values-near', 'flood-zones', 'me-area', 'seek', 'seek-head', 'hazard-streets', 'hazard-points', 'gauges', 'reports', 'route-other', 'route-best', 'route-hazards', 'route-tail', 'endpoints', 'poi'];

function installLayers(map, t) {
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
const STATE_EXT = [-53.6, -25.7, -43.8, -19.4];

/** Mapa sempre vivo: chuva, ruas alagadas e risco aparecem o tempo todo; a rota entra por cima. */
export default function MapView({ region, theme, layers, hazards, rainGrid, gauges, reports, route, choice, from, to, me, pickMode, onPick, focus, onError, padding, searching, zones, onVote, onGo, onChoice }) {
  const el = useRef(null);
  const mapRef = useRef(null);
  const data = useRef({});
  const voteRef = useRef(onVote);
  const goRef = useRef(onGo);
  useEffect(() => { voteRef.current = onVote; goRef.current = onGo; }, [onVote, onGo]);
  // as zonas são só previsão; a chuva medida aparece nos pluviômetros
  const cols = region.rainGrid?.cols || 7;
  const field = useMemo(() => ({ points: fieldPoints(zones?.points, rainGrid, region.bbox, cols) }), [zones, rainGrid, region, cols]);
  const show = useMemo(() => ({ rain: layers.rain, heat: layers.heat }), [layers.rain, layers.heat]);
  const farZones = useMemo(() => renderZones({ points: fieldPoints(zones?.points), ext: STATE_EXT, width: 560, outline: zones?.outline, show }), [zones, show]);
  const nearZones = useMemo(() => {
    const [w, s, e, n] = region.bbox;
    const ext = [w - 0.45, s - 0.45, e + 0.45, n + 0.45];
    const close = (m) => (p) => p.coords[0] > ext[0] - m && p.coords[0] < ext[2] + m && p.coords[1] > ext[1] - m && p.coords[1] < ext[3] + m;
    return renderZones({ points: field.points.filter(close(0.7)), ext, width: 420, outline: zones?.outline, show });
  }, [field, region, zones, show]);
  const outlines = useMemo(() => ({ ...Object.fromEntries((route?.hazards || []).filter((h) => h.poly).map((h) => [h.id, h.poly])), ...region.floodZones }), [region, route]);
  const values = useMemo(() => [zoneValues(zones?.points, zones?.outline, show), zoneValues(rainGrid, zones?.outline, show)], [zones, rainGrid, show]);
  data.current = { values, hazards, field, farZones, nearZones, outlines, gauges, reports, route, choice, from, to, me, layers };
  const markers = useRef([]);
  const readyRef = useRef(false);
  const pois = useRef(new Map()); // tile -> comércios; null enquanto busca
  const fitted = useRef(null);
  const choiceRef = useRef(onChoice);
  useEffect(() => { choiceRef.current = onChoice; });
  const drawn = useRef(1); // quanto da rota já foi desenhado (0 a 1)

  const showPois = (map) => map.getSource('poi')?.setData(fc([...pois.current.values()].flatMap((l) => l || []).map((p) => pt(p.coords, { name: p.name, kind: p.kind, seen: p.seen, told: !!p.told }))));
  const loadPois = (map) => {
    showPois(map);
    if (map.getZoom() < POI_ZOOM) return;
    const b = map.getBounds();
    for (const k of tilesIn([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()])) {
      if (pois.current.has(k)) continue;
      pois.current.set(k, null);
      const [x, y] = k.split('/');
      // falhou: esquece o tile, e o próximo movimento do mapa tenta de novo
      api(`/api/poi?x=${x}&y=${y}`, { timeoutMs: 60_000 }).then((r) => { pois.current.set(k, r.places); if (mapRef.current === map && readyRef.current) showPois(map); }).catch(() => pois.current.delete(k));
    }
  };

  const push = () => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const d = data.current;
    const L = d.layers;
    const hz = L.hazards ? d.hazards || [] : [];
    const set = (id, v) => map.getSource(id)?.setData(v);
    map.setLayoutProperty('poi', 'visibility', L.poi ? 'visible' : 'none');
    if (L.poi) loadPois(map);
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
    set('route-best', lineFc(upTo(best?.coords, drawn.current)));
    const tail = [];
    if (best?.coords?.length && d.to) tail.push([best.coords[best.coords.length - 1], d.to.coords]);
    if (best?.coords?.length && d.from) tail.push([d.from.coords, best.coords[0]]);
    set('route-tail', fc(tail.map((c) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: c } }))));
    set('route-other', fc((d.route?.routes || []).flatMap((r, i) => (i === d.choice ? [] : [{ type: 'Feature', properties: { i }, geometry: { type: 'LineString', coordinates: r.coords } }]))));
    set('me-area', d.me?.accuracy > 30 && d.me.accuracy <= 150 ? fc([{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [circle(d.me.coords, d.me.accuracy)] } }]) : EMPTY);
    set('endpoints', fc([d.me && !(d.me.accuracy > 150) && pt(d.me.coords, { role: 'me' }), d.from && pt(d.from.coords, { role: 'from' }), d.to && pt(d.to.coords, { role: 'to' })].filter(Boolean)));
  };

  // cria o mapa
  useEffect(() => {
    const map = new maplibregl.Map({
      container: el.current,
      style: baseStyle(theme),
      center: region.center,
      zoom: region.zoom - 1.5, // de um pouco mais longe as zonas aparecem inteiras
      minZoom: 5.5,
      maxZoom: 18,
      maxBounds: STATE_BOUNDS,
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: { compact: true },
    });
    map.touchZoomRotate.disableRotation();
    // no desktop o painel fica à direita: o "centro" do mapa é o espaço livre à esquerda
    const wide = window.matchMedia('(min-width: 900px)');
    const pad = () => map.setPadding({ top: 0, bottom: 0, left: 0, right: wide.matches ? 436 : 0 });
    pad();
    wide.addEventListener('change', pad);
    mapRef.current = map;
    map.__theme = theme;
    if (import.meta.env.DEV) window.__map = map;
    map.on('style.load', () => {
      installLayers(map, THEMES[map.__theme]);
      readyRef.current = true;
      push();
    });
    map.on('error', (e) => { if (!map.loaded()) onError?.(e?.error?.message || 'Falha ao carregar o mapa'); });
    let t;
    // recorta as ruas de novo quando chegam tiles ou o mapa para de mexer
    // (não usamos 'idle': com a mancha de chuva o mapa pode nunca ficar ocioso)
    const restreet = () => {
      clearTimeout(t);
      t = setTimeout(() => { if (readyRef.current) map.getSource('hazard-streets')?.setData(computeHazardStreets(map, data.current.layers.hazards ? (data.current.hazards || []).filter((h) => !data.current.outlines[h.id]) : [])); }, 250);
    };
    map.on('sourcedata', (e) => { if (e.sourceId === 'omt' && (e.isSourceLoaded || e.tile)) restreet(); });
    map.on('moveend', restreet);
    map.on('moveend', () => { if (readyRef.current && data.current.layers.poi) loadPois(map); });
    return () => { readyRef.current = false; wide.removeEventListener('change', pad); map.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // troca de tema: novo estilo base, camadas reinstaladas no style.load
  useEffect(() => {
    const map = mapRef.current;
    if (!map || map.__theme === theme) return;
    map.__theme = theme;
    readyRef.current = false;
    map.setStyle(baseStyle(theme), { diff: false });
  }, [theme]);

  useEffect(push, [values, hazards, farZones, nearZones, outlines, gauges, reports, route, choice, from, to, me, layers]); // eslint-disable-line react-hooks/exhaustive-deps

  // espera da rota: enquadra as duas pontas e um traço corre entre elas
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !searching || !from || !to) return;
    const set = (id, c) => { if (mapRef.current === map && readyRef.current) map.getSource(id)?.setData(lineFc(c)); };
    const path = arc(from.coords, to.coords);
    const b = path.reduce((acc, c) => acc.extend(c), new maplibregl.LngLatBounds(path[0], path[0]));
    map.fitBounds(b, { padding: padding(), duration: reduced() ? 0 : 500, maxZoom: 16 });
    set('seek', path);
    let raf = 0;
    const step = (now) => {
      const i = Math.floor(((now % 1400) / 1400) * (path.length + 12));
      set('seek-head', path.slice(Math.max(0, i - 12), i));
      raf = requestAnimationFrame(step);
    };
    if (!reduced()) raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); set('seek', null); set('seek-head', null); };
  }, [searching, from?.coords, to?.coords]); // eslint-disable-line react-hooks/exhaustive-deps

  // rota nova se desenha da origem ao destino
  useEffect(() => {
    if (!route?.computedAt || reduced()) return;
    let raf = 0;
    const t0 = performance.now();
    const step = (now) => {
      drawn.current = Math.min(1, Math.max(0, now - t0) / 900);
      const d = data.current;
      const best = d.route?.routes[d.choice];
      if (readyRef.current) mapRef.current?.getSource('route-best')?.setData(lineFc(upTo(best?.coords, drawn.current)));
      if (drawn.current < 1) raf = requestAnimationFrame(step);
    };
    drawn.current = 0;
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); drawn.current = 1; };
  }, [route?.computedAt]);

  // enquadra a rota e põe as bolhas de tempo (estilo "11 min · Melhor")
  useEffect(() => {
    const map = mapRef.current;
    markers.current.forEach((m) => m.remove());
    markers.current = [];
    if (!map || !route) return;
    const all = route.routes.flatMap((r) => r.coords);
    const b = all.reduce((acc, c) => acc.extend(c), new maplibregl.LngLatBounds(all[0], all[0]));
    if (fitted.current !== route) map.fitBounds(b, { padding: padding(), duration: reduced() ? 0 : 650, maxZoom: 16 });
    fitted.current = route; // trocar de rota não mexe no enquadramento
    const many = route.routes.length > 1;
    route.routes.forEach((r, i) => {
      const best = i === choice;
      const n = r.hazards.length;
      const label = n ? `${n} em alerta` : r.known.length ? `${r.known.length} com registro` : r.gaps.length ? 'Dados parciais' : 'Sem registro';
      const e = document.createElement(many ? 'button' : 'div');
      if (many) { e.type = 'button'; e.setAttribute('aria-pressed', String(best)); e.setAttribute('aria-label', `Rota ${i + 1}: ${minutes(r.durationS)}, ${label}`); e.onclick = (ev) => { ev.stopPropagation(); choiceRef.current?.(i); }; }
      e.className = `route-bubble ${best ? 'is-best' : ''}`;
      e.innerHTML = `<strong>${esc(minutes(r.durationS))}</strong><span>${esc(label)}</span>`;
      const at = r.coords[Math.floor(r.coords.length * [0.42, 0.62, 0.78][i])];
      markers.current.push(new maplibregl.Marker({ element: e, anchor: 'bottom' }).setLngLat(at).addTo(map));
    });
  }, [route, choice]); // eslint-disable-line react-hooks/exhaustive-deps

  // escolher ponto no mapa
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = pickMode ? 'crosshair' : '';
    if (!pickMode) return;
    const h = (e) => onPick([+e.lngLat.lng.toFixed(6), +e.lngLat.lat.toFixed(6)]);
    map.once('click', h);
    return () => map.off('click', h);
  }, [pickMode, onPick]);

  // popups
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const popup = new maplibregl.Popup({ closeButton: true, maxWidth: '280px', className: 'chuva-popup', offset: 14 });
    const STATUS = { alagado: 'Alagado agora, por relato', risco: 'Já alagou e tem chuva forte', normal: 'Já alagou, sem chuva forte' };
    const html = {
      'hazard-points': (p) => {
        const h = (data.current.hazards || []).find((x) => x.id === p.id);
        if (!h) return '';
        const hist = historyText(h.evidence);
        const src = h.evidence?.[0];
        return `<span class="pp-tag pp-tag--${h.status}">${h.status === 'normal' && h.poly ? 'Área de risco, sem chuva forte' : STATUS[h.status]}</span><strong>${esc(h.name)}</strong><span>${esc(h.detail)}, ${esc(h.neighborhood)}</span>`
          + (h.status === 'normal' ? '' : `<span>${esc(riskShort(h))}</span>`)
          + (h.line && !/^(Entre|Rua inteira)/.test(h.detail) ? '<span class="pp-meta">Trecho pintado aproximado: 150 m para cada lado.</span>' : '')
          + (hist ? `<span class="pp-meta">Histórico: ${esc(hist)}${/^https?:\/\//.test(src?.url) ? `. <a href="${esc(src.url)}" target="_blank" rel="noopener noreferrer">${esc(src.source)}</a>` : ''}</span>` : '');
      },
      gauges: (p) => `<strong>Pluviômetro ${esc(p.name)}</strong><span>${esc(String(p.h1).replace('.', ','))} mm na última hora${p.h24 >= 0 ? `, ${esc(String(p.h24).replace('.', ','))} mm em 24 h` : ''}</span><span class="pp-meta">${esc(p.owner)}, ${esc(updated(p.at))}.${p.approx ? ' Posição aproximada.' : ''}</span>`,
      reports: (p) => `<strong>${esc(WATER_LABEL[p.water])}</strong><span>${esc(RAIN_LABEL[p.rain])}</span><span class="pp-meta">Relato ${esc(relTime(new Date(+p.createdAt).toISOString()))}, some ${esc(relTime(new Date(+p.expiresAt).toISOString()))}${+p.still ? `. Confirmado por ${+p.still}` : ''}</span>`
        + `<span class="pp-ask">Ainda está assim?</span><span class="pp-vote"><button type="button" class="btn btn--soft" data-vote="1" data-id="${esc(p.id)}">Ainda está</button><button type="button" class="btn btn--soft" data-vote="0" data-id="${esc(p.id)}">Já passou</button></span>`,
    };
    // por último: alagamento e relato no mesmo toque têm prioridade
    html.poi = (p, [lon, lat]) => `<strong>${esc(p.name)}</strong><span>${POI[p.kind].label}</span><span class="pp-meta">${p.told ? `Corrigido por você em ${p.seen.split('-').reverse().join('/')}` : `Editado no mapa aberto em ${p.seen.slice(5, 7)}/${p.seen.slice(0, 4)}. Pode ter mudado.`}</span><button type="button" class="btn btn--primary" data-go="${lon},${lat}" data-name="${esc(p.name)}">Ir até aqui</button>`;
    // as ruas pintadas abrem o mesmo cartão do ponto
    html['hazard-risk'] = html['hazard-points'];
    html['hazard-quiet'] = html['hazard-points'];
    html['hazard-known'] = html['hazard-points'];
    html['route-hazard-lines'] = html['hazard-points'];
    html['hazard-flood-casing'] = html['hazard-points'];
    html['route-hazards'] = html['hazard-points'];
    html['flood-zones'] = html['hazard-points'];
    html['route-other'] = (p) => { choiceRef.current?.(p.i); return ''; };
    const offs = Object.entries(html).map(([layer, fn]) => {
      const click = (e) => {
        if (pickMode) return;
        const f = e.features?.[0];
        if (e.defaultPrevented) return;
        const body = f && fn(f.properties, f.geometry.coordinates);
        if (layer === 'route-other' && f) e.preventDefault();
        if (body) popup.setLngLat(f.geometry.type === 'Point' ? f.geometry.coordinates : e.lngLat).setHTML(body).addTo(map);
        if (body) e.preventDefault();
      };
      const enter = () => { if (!pickMode) map.getCanvas().style.cursor = 'pointer'; };
      const leave = () => { if (!pickMode) map.getCanvas().style.cursor = ''; };
      map.on('click', layer, click); map.on('mouseenter', layer, enter); map.on('mouseleave', layer, leave);
      return () => { map.off('click', layer, click); map.off('mouseenter', layer, enter); map.off('mouseleave', layer, leave); };
    });
    // toque fora de ponto e rua: diz em que zona a pessoa tocou
    const anywhere = (e) => {
      if (pickMode || e.defaultPrevented) return;
      const d = data.current;
      const v = sampleField(d.field.points, [e.lngLat.lng, e.lngLat.lat]);
      if (!v) return;
      const { lng, lat } = e.lngLat;
      const near = d.field.points.reduce((a, b) => ((b.coords[0] - lng) ** 2 + (b.coords[1] - lat) ** 2 < (a.coords[0] - lng) ** 2 + (a.coords[1] - lat) ** 2 ? b : a));
      const rows = [d.layers.heat && `${HEAT_ZONE[zoneLevel(v.heat)]}${near.heat != null ? `, sensação de até ${Math.round(near.heat)}°` : ''}`, d.layers.rain && `${RAIN_ZONE[zoneLevel(v.rain)]}, chance de ${near.prob}%`].filter(Boolean);
      if (rows.length) popup.setLngLat(e.lngLat).setHTML(`<strong>Neste ponto</strong>${rows.map((r) => `<span>${esc(r)}</span>`).join('')}<span class="pp-meta">Previsão do Open-Meteo, em áreas de alguns quilômetros.</span>`).addTo(map);
    };
    map.on('click', anywhere);
    const vote = (e) => {
      const g = e.target.closest?.('[data-go]');
      if (g) { popup.remove(); goRef.current?.({ title: g.dataset.name, subtitle: '', coords: g.dataset.go.split(',').map((n) => +(+n).toFixed(6)) }); return; }
      const b = e.target.closest?.('[data-vote]');
      if (!b) return;
      popup.remove();
      voteRef.current?.(b.dataset.id, b.dataset.vote === '1');
    };
    const box = map.getContainer();
    box.addEventListener('click', vote);
    return () => { offs.forEach((f) => f()); map.off('click', anywhere); box.removeEventListener('click', vote); popup.remove(); };
  }, [pickMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focus) return;
    // offset e não padding: o padding do flyTo fica no mapa e se soma ao do painel
    const p = padding();
    map.flyTo({ center: focus.coords, zoom: focus.zoom ?? Math.max(map.getZoom(), 15.5), duration: reduced() ? 0 : 700, essential: true, offset: [(p.left - p.right) / 2, (p.top - p.bottom) / 2] });
  }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={el} className="map" role="region" aria-label="Mapa das zonas de chuva e calor, alagamentos e rotas" />;
}
