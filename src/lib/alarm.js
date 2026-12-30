const MIN = 60_000;
/** O teste toca sempre neste prazo. */
export const TEST_MIN = 2;

/** Próxima vez que o relógio marca "HH:MM" depois de `after`. */
export function next(hhmm, after = Date.now()) {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(after);
  d.setHours(h, m, 0, 0);
  if (d <= after) d.setDate(d.getDate() + 1);
  return d.getTime();
}

/** Hora de chegar, ou 0 se a pessoa escolheu a hora de acordar. */
const arrival = (trip, now) => (trip.kind === 'arrive' ? next(trip.arrive, now) : 0);

/** Endereço da conferência. Quem chama acrescenta `&in=`, os minutos até o despertador. `base`: os minutos de rota com que a hora foi marcada. */
export const checkPath = ({ from, to, mode }, test, by = 0, base = 0) => `/api/alarm?from=${from.coords.join(',')}&to=${to.coords.join(',')}&mode=${mode}${test ? '&test=1' : ''}${by ? `&by=${by}` : ''}${mode === 'auto' && !test ? '&traffic=1' : ''}${base && !test ? `&base=${base}` : ''}`;

/** A pergunta feita ao agendar: a previsão para a hora desta viagem. */
export function askPath(trip, test, now = Date.now()) {
  if (test) return `${checkPath(trip, true)}&in=0`;
  const by = arrival(trip, now);
  const wakeAt = by ? by - ((trip.min || 0) + trip.prep) * MIN : next(trip.wake, now);
  return `${checkPath(trip, false, by)}&in=${Math.max(0, Math.round((wakeAt - now) / MIN))}`;
}

/**
 * O que marcar, com a resposta do servidor (`minutes` a mais por causa da chuva e `base` da rota sem ela).
 * `wakeAt`: hora sem chuva. `ringAt`: hora de tocar com a previsão de agora. `by` e `prep`: chegada e minutos entre acordar e sair, ou `by` 0.
 */
export function planAlarm(trip, { minutes, base, traffic, title = '', text = '' }, test, now = Date.now()) {
  const early = minutes || 0;
  const by = test ? 0 : arrival(trip, now), prep = by ? trip.prep : 0;
  const wakeAt = test ? now + (TEST_MIN + early) * MIN : by ? by - (base + prep) * MIN : next(trip.wake, now);
  return { wakeAt, minutes: early, base, ringAt: wakeAt - early * MIN, traffic, by, prep, title, text, path: checkPath(trip, test, by, base), place: trip.to.title, test };
}
