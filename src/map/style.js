import { THEMES } from './palette.js';

const TILES = 'https://tiles.openfreemap.org/planet';
const FONT = ['Noto Sans Regular'];

const width = (k) => ['interpolate', ['exponential', 1.6], ['zoom'],
  10, ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], 1.4 * k, ['secondary', 'tertiary'], 0.9 * k, 0.3 * k],
  14, ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], 6 * k, ['secondary', 'tertiary'], 4.5 * k, 2.4 * k],
  18, ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], 26 * k, ['secondary', 'tertiary'], 20 * k, 14 * k]];
const ROADS = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service'];
const MAJOR = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary'];

/** Estilo próprio, claro ou escuro, sobre tiles OpenStreetMap (OpenMapTiles via OpenFreeMap). */
export function baseStyle(theme = 'claro') {
  const t = THEMES[theme];
  return {
    version: 8,
    name: `chuva-${theme}`,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      omt: { type: 'vector', url: TILES, attribution: '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>' },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': t.land } },
      { id: 'landuse', type: 'fill', source: 'omt', 'source-layer': 'landuse', filter: ['in', ['get', 'class'], ['literal', ['residential', 'suburb', 'neighbourhood', 'commercial', 'industrial']]], paint: { 'fill-color': t.landuse } },
      { id: 'green', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass', 'wetland']]], paint: { 'fill-color': t.park, 'fill-opacity': 0.8 } },
      { id: 'park', type: 'fill', source: 'omt', 'source-layer': 'park', paint: { 'fill-color': t.park } },
      { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': t.water } },
      { id: 'waterway', type: 'line', source: 'omt', 'source-layer': 'waterway', paint: { 'line-color': t.waterLine, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1, 17, 5] } },
      { id: 'building', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 14, paint: { 'fill-color': t.building, 'fill-outline-color': t.buildingLine, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 15, 1] } },
      { id: 'rail', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: ['==', ['get', 'class'], 'rail'], paint: { 'line-color': t.rail, 'line-width': 1.2, 'line-dasharray': [3, 3] } },
      { id: 'road-casing', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 12, filter: ['in', ['get', 'class'], ['literal', ROADS]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ['match', ['get', 'class'], MAJOR, t.roadMajorCasing, t.roadCasing], 'line-width': width(1.3) } },
      { id: 'road', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: ['in', ['get', 'class'], ['literal', ROADS]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ['match', ['get', 'class'], MAJOR, t.roadMajor, t.road], 'line-width': width(1) } },
      { id: 'road-label', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 14,
        layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 14, 10.5, 18, 13.5], 'text-max-angle': 30 },
        paint: { 'text-color': t.label, 'text-halo-color': t.halo, 'text-halo-width': 1.6 } },
      { id: 'water-label', type: 'symbol', source: 'omt', 'source-layer': 'water_name', minzoom: 11,
        layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 12 },
        paint: { 'text-color': t.waterLabel, 'text-halo-color': t.water, 'text-halo-width': 1 } },
      { id: 'place-label', type: 'symbol', source: 'omt', 'source-layer': 'place',
        filter: ['in', ['get', 'class'], ['literal', ['suburb', 'neighbourhood', 'quarter', 'town', 'city', 'village']]],
        layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': ['match', ['get', 'class'], ['city', 'town'], 15, 12], 'text-max-width': 8, 'text-padding': 6, 'text-variable-anchor': ['center', 'top', 'bottom', 'left', 'right'], 'text-radial-offset': 0.9 },
        paint: { 'text-color': ['match', ['get', 'class'], ['city', 'town'], t.labelStrong, t.label], 'text-halo-color': t.halo, 'text-halo-width': 1.8 } },
    ],
  };
}
