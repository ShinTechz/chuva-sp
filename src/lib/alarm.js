const MIN = 60_000;
/** Minutos antes de tocar em que o celular consulta a rota: dá tempo de tentar 3 vezes. */
const LEAD = 3 * MIN;
/** A previsão do período "agora" cobre 3 horas: sair depois disso não dá para conferir. */
export const MAX_GAP_MIN = 180;

/** Próxima vez que o relógio marca "HH:MM" depois de `after`. */
function next(hhmm, after) {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(after);
  d.setHours(h, m, 0, 0);
  if (d <= after) d.setDate(d.getDate() + 1);
  return d.getTime();
}

const pathOf = ({ from, to, mode }, inMin, test) => `/api/alarm?from=${from.coords.join(',')}&to=${to.coords.join(',')}&mode=${mode}&in=${inMin}${test ? '&test=1' : ''}`;
const plan = (trip, wakeAt, inMin, now, test) => {
  const earlyAt = wakeAt - trip.early * MIN;
  return { wakeAt, earlyAt, checkAt: Math.max(now, earlyAt - LEAD), path: pathOf(trip, inMin, test), place: trip.to.title, test };
};

/** Horários do despertador de verdade, ou `{ error }` se a saída fica longe demais de acordar. */
export function realAlarm(trip, now = Date.now()) {
  const wakeAt = next(trip.wake, now), gap = (next(trip.leave, wakeAt) - wakeAt) / MIN;
  if (gap + trip.early > MAX_GAP_MIN) return { error: `Entre acordar mais cedo e sair cabem até ${MAX_GAP_MIN / 60} horas. Confira os dois horários.` };
  return plan(trip, wakeAt, gap + trip.early, now, false);
}

/** Teste: sorteia de 1 a 59 minutos. O alerta falso chega nessa hora, como se a normal fosse `early` minutos depois. */
export function testAlarm(trip, now = Date.now(), random = Math.random) {
  const minutes = 1 + Math.floor(random() * 59);
  return { ...plan(trip, now + (minutes + trip.early) * MIN, trip.early, now, true), minutes };
}
