import { haversine } from './geo.js';
import { nearestGridPoint } from './series.js';

const STRONG_RAIN = 2.5; // mm/h, de moderada para cima
const HOT = 32; // sensação, °C
const SAMPLES = 40;
const HOURS_AHEAD = 3;
const RELEVANT_MIN = 3; // diferença menor que isso não vale mudar o horário

const shift = (local, minutes) => new Date(Date.parse(`${local}:00Z`) + minutes * 60_000).toISOString().slice(0, 16);

/** Minutos da viagem sob chuva moderada ou mais, sob qualquer chuva e sob calor forte, saindo em `startLocal`. */
export function exposure({ coords, durationS }, grid, startLocal) {
  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + haversine(coords[i - 1], coords[i]));
  const total = cum.at(-1) || 1;
  const stepMin = durationS / 60 / SAMPLES;
  const out = { strongMin: 0, wetMin: 0, hotMin: 0 };
  let j = 0;
  for (let s = 0; s < SAMPLES; s++) {
    const f = (s + 0.5) / SAMPLES;
    while (j < cum.length - 1 && cum[j + 1] < f * total) j++;
    const time = `${shift(startLocal, f * durationS / 60).slice(0, 13)}:00`;
    const h = nearestGridPoint(grid, coords[j])?.hours.find((x) => x.time === time);
    if (!h) return null;
    if ((h.precipitation ?? 0) >= STRONG_RAIN) out.strongMin += stepMin;
    if ((h.precipitation ?? 0) >= 0.2) out.wetMin += stepMin;
    if ((h.feels ?? 0) >= HOT) out.hotMin += stepMin;
  }
  for (const k of Object.keys(out)) out[k] = Math.round(out[k]);
  return out;
}

/** Compara sair agora (ou no início do período) e em 1, 2 e 3 horas. O calor só pesa para quem vai a pé. */
export function bestDeparture(route, grid, startLocal, mode) {
  const options = [];
  for (let h = 0; h <= HOURS_AHEAD; h++) {
    const time = shift(startLocal, h * 60);
    const e = exposure(route, grid, time);
    if (e) options.push({ time, ...e, score: e.wetMin + 2 * e.strongMin + (mode === 'pedestrian' ? e.hotMin : 0) });
  }
  if (!options.length) return null;
  const first = options[0];
  const best = options.reduce((a, o) => (o.score < a.score ? o : a));
  const clock = (t) => `${Number(t.slice(11, 13))}h${t.slice(14, 16) === '00' ? '' : t.slice(14, 16)}`;
  const wait = first.score - best.score >= RELEVANT_MIN;
  const lessRain = first.wetMin - best.wetMin;
  const lessHeat = first.hotMin - best.hotMin;
  let text;
  if (wait) {
    text = lessRain >= RELEVANT_MIN ? `${lessRain} min a menos na chuva do que saindo às ${clock(first.time)}.`
      : lessHeat >= RELEVANT_MIN && mode === 'pedestrian' ? `${lessHeat} min a menos sob calor forte do que saindo às ${clock(first.time)}.`
        : `Chuva mais fraca no caminho do que saindo às ${clock(first.time)}.`;
  } else if (options.every((o) => o.wetMin === 0)) {
    text = mode === 'pedestrian' && first.hotMin >= RELEVANT_MIN ? `Sem chuva no caminho. O calor forte segue nas próximas ${HOURS_AHEAD} horas: leve água.` : `Sem chuva no caminho nas próximas ${HOURS_AHEAD} horas.`;
  } else text = `Esperar até ${HOURS_AHEAD} horas não melhora o caminho.`;
  return { wait, time: wait ? best.time : first.time, title: wait ? `Melhor sair às ${clock(best.time)}` : `Pode sair às ${clock(first.time)}`, text, options: options.map(({ score, ...o }) => o) };
}

/** Por que a rota recomendada é a melhor, em uma frase. Null quando a própria rota já traz uma nota. */
export function whyRoute(plan, hazards) {
  const name = Object.fromEntries(hazards.map((h) => [h.id, h.name]));
  if (plan.outcome === 'livre') return 'É a mais rápida e não passa por nenhum ponto alagado ou que pode alagar neste horário.';
  if (plan.outcome !== 'desvio') return null;
  const avoided = plan.primary.hazards.filter((id) => !plan.alternative.hazards.includes(id)).map((id) => name[id]).filter(Boolean);
  if (!avoided.length) return null;
  const extra = Math.round(plan.alternative.extraS / 60);
  const shown = avoided.slice(0, 2).join(' e ') + (avoided.length > 2 ? ` e mais ${avoided.length - 2}` : '');
  return `Evita ${shown}, ${extra > 0 ? `por ${extra} min a mais` : 'sem demorar mais'}.`;
}
