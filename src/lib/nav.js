const R = 6371000, rad = (d) => (d * Math.PI) / 180;
/** Vetor em metros de a até b (plano, bom para distâncias de rua). */
const delta = (a, b) => [rad(b[0] - a[0]) * Math.cos(rad((a[1] + b[1]) / 2)) * R, rad(b[1] - a[1]) * R];

/** Metros andados até cada ponto do traçado. */
export function track(coords) {
  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + Math.hypot(...delta(coords[i - 1], coords[i])));
  return cum;
}

/** Ponto do traçado mais perto de `p`: `along` metros desde a partida, `off` metros de distância, `heading` do trecho. */
function nearest(coords, cum, p, lo, hi) {
  let best = { off: Infinity, along: 0, heading: 0 };
  for (let i = 1; i < coords.length; i++) {
    if (cum[i] < lo || cum[i - 1] > hi) continue;
    const [dx, dy] = delta(coords[i - 1], coords[i]), [px, py] = delta(coords[i - 1], p);
    const len2 = dx * dx + dy * dy, t = len2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / len2)) : 0;
    const off = Math.hypot(px - t * dx, py - t * dy);
    if (off < best.off) best = { off, along: cum[i - 1] + t * (cum[i] - cum[i - 1]), heading: (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360 };
  }
  return best;
}
/** Procura primeiro logo à frente de onde a pessoa estava: rota que passa duas vezes na mesma rua não pula de trecho. */
export function snap(coords, cum, p, last = 0) {
  const near = nearest(coords, cum, p, last - 60, last + 800);
  return near.off < 40 ? near : nearest(coords, cum, p, 0, Infinity);
}

/** Próxima manobra e quanto falta. */
export function progress(route, cum, along) {
  const total = cum.at(-1) || 1, left = Math.max(0, total - along);
  const i = route.steps.findIndex((s) => cum[s.at] > along + 8);
  const index = i < 0 ? route.steps.length - 1 : i;
  return { index, step: route.steps[index], toNext: Math.max(0, cum[route.steps[index].at] - along), left, leftS: route.durationS * (left / total) };
}

/** O que falar agora: um aviso de longe e outro em cima da hora, uma vez cada (`said` lembra). */
export function speech({ index, step, toNext }, speed, walking, said) {
  const near = walking ? 15 : Math.max(50, speed * 6), far = walking ? 60 : Math.max(300, speed * 25);
  const once = (k, text) => (said.has(k) ? null : (said.add(k), text));
  if (toNext <= near) { said.add(`${index}:far`); return once(`${index}:near`, step.text); }
  if (toNext <= far) return once(`${index}:far`, `Em ${Math.round(toNext / 10) * 10} metros, ${step.text[0].toLowerCase()}${step.text.slice(1)}`);
  return null;
}
