import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { baseStyle } from './style.js';
import { THEMES } from './palette.js';
import { computeHazardStreets } from './hazardStreets.js';
import { fillLayers, installLayers, fc, lineFc, pt, upTo } from './layers.js';
import { attachPopups, esc } from './popups.js';
import { renderZones, zoneValues, fieldPoints } from './zoneField.js';
import { POI_ZOOM, tilesIn } from './poi.js';
import { api } from '../lib/api.js';
import { minutes } from '../lib/format.js';

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// estado de São Paulo com folga
const STATE_BOUNDS = [[-54.5, -26.5], [-42.8, -18.6]];
/** Arco entre dois pontos, só para a espera da rota (não é um caminho). */
const arc = ([x1, y1], [x2, y2], n = 48) => {
  const cx = (x1 + x2) / 2 - (y2 - y1) * 0.18, cy = (y1 + y2) / 2 + (x2 - x1) * 0.18;
  return Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [u * u * x1 + 2 * u * t * cx + t * t * x2, u * u * y1 + 2 * u * t * cy + t * t * y2]; });
};
const STATE_EXT = [-53.6, -25.7, -43.8, -19.4];

/** Mapa sempre vivo: chuva, ruas alagadas e risco aparecem o tempo todo; a rota entra por cima. */
export default function MapView({ region, theme, layers, hazards, rainGrid, gauges, reports, route, choice, from, to, me, pickMode, onPick, focus, onError, padding, searching, zones, nav, onVote, onGo, onChoice }) {
  const el = useRef(null);
  const mapRef = useRef(null);
  const data = useRef({});
  const on = useRef({}); // sempre as funções da última renderização
  const going = !!nav; // navegando
  useEffect(() => { Object.assign(on.current, { vote: onVote, go: onGo, choice: onChoice, loose: nav?.onLoose }); });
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
  // antes dos outros efeitos, que leem daqui
  useLayoutEffect(() => { data.current = { values, hazards, field, farZones, nearZones, outlines, gauges, reports, route, choice, from, to, me, layers }; });
  const markers = useRef([]);
  const readyRef = useRef(false);
  const pois = useRef(new Map()); // tile -> comércios; null enquanto busca
  const fitted = useRef(null);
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
    if (d.layers.poi) loadPois(map);
    fillLayers(map, d, drawn.current);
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
    if (!route?.computedAt || reduced() || nav) return;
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
  }, [route?.computedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  // enquadra a rota e põe as bolhas de tempo (estilo "11 min · Melhor")
  useEffect(() => {
    const map = mapRef.current;
    markers.current.forEach((m) => m.remove());
    markers.current = [];
    if (!map || !route || nav) return;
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
      if (many) { e.type = 'button'; e.setAttribute('aria-pressed', String(best)); e.setAttribute('aria-label', `Rota ${i + 1}: ${minutes(r.durationS)}, ${label}`); e.onclick = (ev) => { ev.stopPropagation(); on.current.choice(i); }; }
      e.className = `route-bubble ${best ? 'is-best' : ''}`;
      e.innerHTML = `<strong>${esc(minutes(r.durationS))}</strong><span>${esc(label)}</span>`;
      const at = r.coords[Math.floor(r.coords.length * [0.42, 0.62, 0.78][i])];
      markers.current.push(new maplibregl.Marker({ element: e, anchor: 'bottom' }).setLngLat(at).addTo(map));
    });
  }, [route, choice, going]); // eslint-disable-line react-hooks/exhaustive-deps

  // navegação: o mapa anda e gira com a pessoa até ela arrastar
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !going) return;
    const loose = () => on.current.loose?.();
    map.on('dragstart', loose);
    return () => { map.off('dragstart', loose); fitted.current = null; map.easeTo({ bearing: 0, pitch: 0, duration: 0 }); };
  }, [going]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !nav?.now || !nav.follow) return;
    // a pessoa fica um pouco abaixo do meio: o que importa está à frente
    map.easeTo({ center: nav.now.pos, bearing: nav.now.heading, pitch: 50, zoom: Math.max(16.5, Math.min(map.getZoom(), 18)), offset: [0, 90], duration: reduced() ? 0 : 900, easing: (t) => t, essential: true });
  }, [nav?.now, nav?.follow]); // eslint-disable-line react-hooks/exhaustive-deps

  // endereço a conferir: um pino grande, que não se confunde com os pontos do mapa
  useEffect(() => {
    if (pickMode !== 'check' || !to) return;
    const m = new maplibregl.Marker({ color: '#1B4965', scale: 1.4 }).setLngLat(to.coords).addTo(mapRef.current);
    return () => m.remove();
  }, [pickMode, to]);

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
    return attachPopups(map, { data: () => data.current, on: on.current, picking: !!pickMode });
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
