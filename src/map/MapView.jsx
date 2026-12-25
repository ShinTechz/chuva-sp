import { useEffect, useMemo, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { baseStyle } from './style.js';
import { THEMES } from './palette.js';
import { installImages } from './images.js';
import { computeHazardStreets } from './hazardStreets.js';
import { renderRainField, renderHeatField } from './fields.js';
import { WATER_LABEL, RAIN_LABEL, relTime, minutes, historyText, riskShort } from '../lib/format.js';

const EMPTY = { type: 'FeatureCollection', features: [] };
const fc = (features) => ({ type: 'FeatureCollection', features });
const pt = (coords, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: coords } });
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const SOURCES = ['hazard-streets', 'hazard-points', 'gauges', 'reports', 'route-other', 'route-best', 'route-tail', 'endpoints', 'values'];

function installLayers(map, t) {
  installImages(map, t);
  for (const id of SOURCES) if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: EMPTY });
  const before = 'road-label';

  // ruas: risco = âmbar cheio com traço escuro no meio; alagado = azul elétrico com hachura.
  // Nunca depende só de cor: o padrão interno muda junto.
  const w = (a, b) => ['interpolate', ['linear'], ['zoom'], 12, a, 16, b];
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
  map.addLayer({ id: 'route-tail', type: 'line', source: 'route-tail', layout: { 'line-cap': 'round' }, paint: { 'line-color': t.route, 'line-width': 3, 'line-dasharray': [0.5, 2] } });

  map.addLayer({ id: 'gauges', type: 'circle', source: 'gauges', paint: {
    'circle-radius': ['interpolate', ['linear'], ['get', 'h1'], 0, 5, 5, 8, 20, 12],
    'circle-color': ['case', ['>', ['get', 'h1'], 0], '#62B6CB', t.pointFill],
    'circle-stroke-color': '#62B6CB', 'circle-stroke-width': 2 } });
  map.addLayer({ id: 'gauges-label', type: 'symbol', source: 'gauges', minzoom: 12.5, layout: {
    'text-field': ['concat', ['number-format', ['get', 'h1'], { locale: 'pt-BR', 'max-fraction-digits': 1 }], ' mm/h'],
    'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-offset': [0, 1.4], 'text-anchor': 'top' },
    paint: { 'text-color': t.labelStrong, 'text-halo-color': t.halo, 'text-halo-width': 1.8 } });

  // valores escritos no mapa, como na TV: sensação e, quando chove, o pico da hora
  map.addLayer({ id: 'values', type: 'symbol', source: 'values', layout: {
    'text-field': ['get', 'label'], 'text-font': ['Noto Sans Regular'], 'text-size': 15, 'text-padding': 14, 'text-line-height': 1.15 },
    paint: { 'text-color': t.labelStrong, 'text-halo-color': t.halo, 'text-halo-width': 2.2 } });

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

/** Campo (chuva ou calor) como imagem georreferenciada, abaixo das ruas; a chuva fica sobre o calor. */
function setField(map, id, field) {
  const src = map.getSource(id);
  if (!field) { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none'); return; }
  if (src) src.updateImage(field);
  else {
    map.addSource(id, { type: 'image', ...field });
    const above = id === 'heat' && map.getLayer('rain') ? 'rain' : map.getLayer('road-casing') ? 'road-casing' : undefined;
    map.addLayer({ id, type: 'raster', source: id, paint: { 'raster-resampling': 'linear', 'raster-fade-duration': 0, 'raster-opacity': 1 } }, above);
  }
  map.setLayoutProperty(id, 'visibility', 'visible');
}

/** Mapa sempre vivo: chuva, ruas alagadas e risco aparecem o tempo todo; a rota entra por cima. */
export default function MapView({ region, theme, period, layers, hazards, rainGrid, gauges, reports, route, choice, from, to, me, pickMode, onPick, focus, onError, onVote, padding }) {
  const el = useRef(null);
  const mapRef = useRef(null);
  const data = useRef({});
  // no "Agora" a medição dos pluviômetros entra no campo; nos outros períodos só a previsão
  const rainField = useMemo(() => renderRainField({
    grid: rainGrid,
    gauges: period === 'agora' ? (gauges?.stations || []).filter((s) => s.online && s.coords).map((s) => ({ coords: s.coords, h1: s.acc.h1 ?? 0 })) : [],
    bbox: region.bbox, cols: region.rainGrid?.cols || 7, rows: region.rainGrid?.rows || 5, theme,
  }), [rainGrid, gauges, period, theme, region]);
  const heatField = useMemo(() => renderHeatField({ grid: rainGrid, bbox: region.bbox, cols: region.rainGrid?.cols || 7, rows: region.rainGrid?.rows || 5 }), [rainGrid, region]);
  const vote = useRef(onVote);
  vote.current = onVote;
  data.current = { baked: region.floodStreets, hazards, rainGrid, rainField, heatField, gauges, reports, route, choice, from, to, me, layers };
  const markers = useRef([]);
  const readyRef = useRef(false);

  const push = () => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const d = data.current;
    const L = d.layers;
    const hz = L.hazards ? d.hazards || [] : [];
    const set = (id, v) => map.getSource(id)?.setData(v);
    setField(map, 'heat', L.heat ? d.heatField : null);
    setField(map, 'rain', L.rain ? d.rainField : null);
    set('values', fc((d.rainGrid || []).map((g) => {
      const label = [L.heat && g.feels !== null ? `${Math.round(g.feels)}°` : null, L.rain && g.peak >= 0.2 ? `${String(g.peak).replace('.', ',')} mm` : null].filter(Boolean).join('\n');
      return label && pt(g.coords, { label, feels: g.feels, peak: g.peak, probability: g.probability });
    }).filter(Boolean)));
    set('hazard-points', fc(hz.map((h) => pt(h.coords, { id: h.id, status: h.status }))));
    set('hazard-streets', computeHazardStreets(map, hz, d.baked));
    set('gauges', fc(L.gauges ? (d.gauges?.stations || []).filter((s) => s.online && s.coords).map((s) => pt(s.coords, { id: s.id, name: s.name, h1: s.acc.h1 ?? 0, h24: s.acc.h24 ?? 0, at: s.lastReadingAt })) : []));
    set('reports', fc(L.reports ? (d.reports || []).map((r) => pt([r.lon, r.lat], { id: r.id, water: r.water, rain: r.rain, still: r.still || 0, createdAt: r.createdAt, expiresAt: r.expiresAt })) : []));
    const best = d.route && (d.choice === 'alternative' ? d.route.alternative : d.route.primary);
    const other = d.route && (d.choice === 'alternative' ? d.route.primary : d.route.alternative);
    const line = (r) => (r ? fc([{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: r.coords } }]) : EMPTY);
    set('route-best', line(best));
    const tail = [];
    if (best?.coords?.length && d.to) tail.push([best.coords[best.coords.length - 1], d.to.coords]);
    if (best?.coords?.length && d.from) tail.push([d.from.coords, best.coords[0]]);
    set('route-tail', fc(tail.map((c) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: c } }))));
    set('route-other', line(other));
    set('endpoints', fc([d.me && pt(d.me, { role: 'me' }), d.from && pt(d.from.coords, { role: 'from' }), d.to && pt(d.to.coords, { role: 'to' })].filter(Boolean)));
  };

  // cria o mapa
  useEffect(() => {
    const map = new maplibregl.Map({
      container: el.current,
      style: baseStyle(theme),
      center: region.center,
      zoom: region.zoom,
      minZoom: 10,
      maxZoom: 18,
      maxBounds: [[region.bbox[0] - 0.15, region.bbox[1] - 0.12], [region.bbox[2] + 0.15, region.bbox[3] + 0.12]],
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
      t = setTimeout(() => { if (readyRef.current) map.getSource('hazard-streets')?.setData(computeHazardStreets(map, data.current.layers.hazards ? data.current.hazards || [] : [], data.current.baked)); }, 250);
    };
    map.on('sourcedata', (e) => { if (e.sourceId === 'omt' && (e.isSourceLoaded || e.tile)) restreet(); });
    map.on('moveend', restreet);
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

  useEffect(push, [hazards, rainField, heatField, gauges, reports, route, choice, from, to, me, layers]); // eslint-disable-line react-hooks/exhaustive-deps

  // enquadra a rota e põe as bolhas de tempo (estilo "11 min · Melhor")
  useEffect(() => {
    const map = mapRef.current;
    markers.current.forEach((m) => m.remove());
    markers.current = [];
    if (!map || !route?.primary) return;
    const all = [...route.primary.coords, ...(route.alternative?.coords || [])];
    const b = all.reduce((acc, c) => acc.extend(c), new maplibregl.LngLatBounds(all[0], all[0]));
    map.fitBounds(b, { padding: padding(), duration: reduced() ? 0 : 650, maxZoom: 16 });
    const bubble = (r, best, label) => {
      const e = document.createElement('div');
      e.className = `route-bubble ${best ? 'is-best' : ''}`;
      e.innerHTML = `<strong>${esc(minutes(r.durationS))}</strong>${label ? `<span>${esc(label)}</span>` : ''}`;
      const at = r.coords[Math.floor(r.coords.length * (best ? 0.42 : 0.6))];
      markers.current.push(new maplibregl.Marker({ element: e, anchor: 'bottom' }).setLngLat(at).addTo(map));
    };
    const altBest = choice === 'alternative' && route.alternative;
    const solo = !route.alternative;
    bubble(route.primary, !altBest, solo ? (route.outcome === 'livre' ? 'Sem risco' : 'Única rota') : 'Mais rápida');
    if (route.alternative) bubble(route.alternative, !!altBest, 'Mais segura');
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
    const STATUS = { alagado: 'Alagado agora', risco: 'Pode alagar (estimativa)', normal: 'Ponto que costuma alagar' };
    const html = {
      'hazard-points': (p) => {
        const h = (data.current.hazards || []).find((x) => x.id === p.id);
        if (!h) return '';
        const hist = historyText(h.evidence);
        const src = h.evidence?.[0];
        return `<span class="pp-tag pp-tag--${h.status}">${STATUS[h.status]}</span><strong>${esc(h.name)}</strong><span>${esc(h.detail)}, ${esc(h.neighborhood)}</span>`
          + `<span>${esc(riskShort(h))}</span>`
          + (hist ? `<span class="pp-meta">Histórico: ${esc(hist)}${src?.url ? `. <a href="${esc(src.url)}" target="_blank" rel="noopener noreferrer">${esc(src.source)}</a>` : ''}</span>` : '');
      },
      gauges: (p) => `<strong>Pluviômetro ${esc(p.name)}</strong><span>${esc(String(p.h1).replace('.', ','))} mm na última hora, ${esc(String(p.h24).replace('.', ','))} mm em 24 h</span><span class="pp-meta">CEMADEN, leitura ${esc(relTime(p.at))}. Posição aproximada.</span>`,
      reports: (p) => `<strong>${esc(WATER_LABEL[p.water])}</strong><span>${esc(RAIN_LABEL[p.rain])}</span><span class="pp-meta">Relato ${esc(relTime(new Date(+p.createdAt).toISOString()))}, some ${esc(relTime(new Date(+p.expiresAt).toISOString()))}${p.still ? `. ${p.still === 1 ? '1 pessoa confirmou' : `${p.still} pessoas confirmaram`}` : ''}</span>`
        + `<span class="pp-vote"><button type="button" data-vote="1" data-id="${esc(p.id)}">Ainda está</button><button type="button" data-vote="0" data-id="${esc(p.id)}">Já passou</button></span>`,
      values: (p) => (p.feels === null || p.feels === undefined ? '' : `<strong>Sensação de até ${Math.round(p.feels)}°</strong>`)
        + `<span>${p.peak >= 0.2 ? `Chuva de até ${esc(String(p.peak).replace('.', ','))} mm/h` : 'Sem chuva prevista'}${p.probability === null || p.probability === undefined ? '' : `, ${p.probability}% de chance`}</span><span class="pp-meta">Previsão do Open-Meteo para o período escolhido.</span>`,
    };
    // as ruas pintadas abrem o mesmo cartão do ponto
    html['hazard-risk'] = html['hazard-points'];
    html['hazard-flood-casing'] = html['hazard-points'];
    const offs = Object.entries(html).map(([layer, fn]) => {
      const click = (e) => {
        if (pickMode || (layer === 'values' && map.queryRenderedFeatures(e.point, { layers: Object.keys(html).filter((l) => l !== 'values') }).length)) return;
        const f = e.features?.[0];
        const body = f && fn(f.properties);
        if (body) popup.setLngLat(f.geometry.type === 'Point' ? f.geometry.coordinates : e.lngLat).setHTML(body).addTo(map);
        popup.getElement()?.querySelectorAll('[data-vote]').forEach((b) => b.addEventListener('click', () => { popup.remove(); vote.current?.(b.dataset.id, b.dataset.vote === '1'); }));
      };
      const enter = () => { if (!pickMode) map.getCanvas().style.cursor = 'pointer'; };
      const leave = () => { if (!pickMode) map.getCanvas().style.cursor = ''; };
      map.on('click', layer, click); map.on('mouseenter', layer, enter); map.on('mouseleave', layer, leave);
      return () => { map.off('click', layer, click); map.off('mouseenter', layer, enter); map.off('mouseleave', layer, leave); };
    });
    return () => { offs.forEach((f) => f()); popup.remove(); };
  }, [pickMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focus) return;
    map.flyTo({ center: focus.coords, zoom: focus.zoom ?? Math.max(map.getZoom(), 15.5), duration: reduced() ? 0 : 700, essential: true, padding: padding() });
  }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={el} className="map" role="region" aria-label="Mapa de chuva, alagamentos e rotas em Santos" />;
}
