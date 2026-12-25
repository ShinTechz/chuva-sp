import santos from './santos/index.js';

export const regions = { [santos.id]: santos };
export const defaultRegion = santos.id;

export function getRegion(id) {
  return regions[id] || null;
}

/** Versão pública (sem dados internos) para o front */
export function publicRegion(r) {
  const { id, name, uf, center, zoom, bbox, zones, layers, floodPoints, rainGrid, floodStreets } = r;
  return { id, name, uf, center, zoom, bbox, zones, layers, floodPoints, rainGrid, floodStreets };
}
