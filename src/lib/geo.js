export function circle([lon, lat], radiusM, steps = 32) {
  const ring = [];
  const dLat = radiusM / 111_320;
  const dLon = radiusM / (111_320 * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * 2 * Math.PI;
    ring.push([lon + dLon * Math.cos(a), lat + dLat * Math.sin(a)]);
  }
  return ring;
}

export function nearestZone(zones, coords) {
  if (!coords) return zones[0];
  let best = zones[0], bd = Infinity;
  for (const z of zones) {
    const d = (z.coords[0] - coords[0]) ** 2 + (z.coords[1] - coords[1]) ** 2;
    if (d < bd) { bd = d; best = z; }
  }
  return best;
}
