const R = 6371000;
const rad = (d) => (d * Math.PI) / 180;

/** distância em metros entre [lon,lat] */
export function haversine([lon1, lat1], [lon2, lat2]) {
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** distância (m) de um ponto a um segmento, projeção equiretangular local (ok para < 50 km) */
export function pointSegmentDistance(p, a, b) {
  const k = Math.cos(rad(p[1]));
  const ax = (a[0] - p[0]) * k, ay = a[1] - p[1];
  const bx = (b[0] - p[0]) * k, by = b[1] - p[1];
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 ? -(ax * dx + ay * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const x = ax + t * dx, y = ay + t * dy;
  return Math.sqrt(x * x + y * y) * (Math.PI / 180) * R;
}

export function pointLineDistance(p, coords) {
  let min = Infinity;
  for (let i = 1; i < coords.length; i++) min = Math.min(min, pointSegmentDistance(p, coords[i - 1], coords[i]));
  return min;
}

/** polígono (anel fechado [lon,lat]) aproximando um círculo */
export function circlePolygon([lon, lat], radiusM, steps = 16) {
  const ring = [];
  const dLat = radiusM / 111_320;
  const dLon = radiusM / (111_320 * Math.cos(rad(lat)));
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * 2 * Math.PI;
    ring.push([+(lon + dLon * Math.cos(a)).toFixed(6), +(lat + dLat * Math.sin(a)).toFixed(6)]);
  }
  return ring;
}

export function inBbox([lon, lat], [minLon, minLat, maxLon, maxLat]) {
  return lon >= minLon && lon <= maxLon && lat >= minLat && lat <= maxLat;
}

/** decodifica polyline com precisão 6 (formato do Valhalla) para [lon,lat] */
export function decodePolyline6(str) {
  const coords = [];
  let index = 0, lat = 0, lon = 0;
  while (index < str.length) {
    for (const which of [0, 1]) {
      let result = 0, shift = 0, b;
      do {
        b = str.charCodeAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (which === 0) lat += delta; else lon += delta;
    }
    coords.push([lon / 1e6, lat / 1e6]);
  }
  return coords;
}

/** a linha passa por dentro de algum polígono? (amostra a cada ~15 m) */
export function lineInPolygons(coords, polys) {
  const [w, s, e, n] = bboxOf(polys);
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1], b = coords[i];
    if (Math.max(a[0], b[0]) < w || Math.min(a[0], b[0]) > e || Math.max(a[1], b[1]) < s || Math.min(a[1], b[1]) > n) continue;
    const k = Math.max(1, Math.ceil(haversine(a, b) / 15));
    for (let j = 0; j <= k; j++) if (inPolygons([a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k], polys)) return true;
  }
  return false;
}

/** Douglas-Peucker num anel fechado, tolerância em metros */
export function simplifyRing(ring, tolM) {
  const dp = (pts) => {
    if (pts.length < 3) return pts;
    let max = 0, at = 0;
    for (let i = 1; i < pts.length - 1; i++) { const d = pointSegmentDistance(pts[i], pts[0], pts.at(-1)); if (d > max) { max = d; at = i; } }
    return max <= tolM ? [pts[0], pts.at(-1)] : [...dp(pts.slice(0, at + 1)).slice(0, -1), ...dp(pts.slice(at))];
  };
  const mid = ring.length >> 1; // começa e termina no mesmo ponto: divide em dois
  const res = [...dp(ring.slice(0, mid + 1)).slice(0, -1), ...dp(ring.slice(mid))];
  return res.length >= 4 ? res : ring;
}

/** retângulo [minLon,minLat,maxLon,maxLat] de uma lista de polígonos GeoJSON */
export function bboxOf(polys) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [outer] of polys) for (const [lon, lat] of outer) {
    b[0] = Math.min(b[0], lon); b[1] = Math.min(b[1], lat); b[2] = Math.max(b[2], lon); b[3] = Math.max(b[3], lat);
  }
  return b;
}

/** ponto dentro de algum dos polígonos (buracos contam como fora) */
export function inPolygons([x, y], polys) {
  return polys.some((rings) => {
    let inside = false;
    for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  });
}

export function nearestGridPoint(grid, coords) {
  let best = null, bd = Infinity;
  for (const g of grid || []) {
    const d = haversine(coords, g.coords);
    if (d < bd) { bd = d; best = g; }
  }
  return best;
}
