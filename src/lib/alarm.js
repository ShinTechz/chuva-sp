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

/** Endereço da conferência. Quem chama acrescenta `&in=`, os minutos até o despertador. */
export const checkPath = ({ from, to, mode }, test) => `/api/alarm?from=${from.coords.join(',')}&to=${to.coords.join(',')}&mode=${mode}${test ? '&test=1' : ''}`;

/** O que marcar. `minutes`: quanto a melhor rota demora a mais com chuva; é o que o despertador adianta. */
export function planAlarm(trip, minutes, test, now = Date.now()) {
  const wakeAt = test ? now + (TEST_MIN + minutes) * MIN : next(trip.wake, now);
  return { wakeAt, minutes, ringAt: test ? wakeAt - minutes * MIN : wakeAt, path: checkPath(trip, test), place: trip.to.title, test };
}
