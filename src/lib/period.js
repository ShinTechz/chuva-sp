import { useState } from 'react';
import { periodStart } from '../../server/lib/periods.js';

/** Horários que ainda dá para escolher no dia. "Hoje" começa em "Agora" e nunca mostra o que já passou. */
export const periodsOf = (periods, nowHour, tomorrow) => Object.keys(periods)
  .filter((id) => (periods[id].nextHours ? !tomorrow : !!periods[id].tomorrow === tomorrow && periodStart(periods[id], nowHour) < periods[id].end));

const hourInSp = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'America/Sao_Paulo' });

/** Período escolhido. Se ele passa com o app aberto, volta para "Agora". */
export function usePeriod(periods, now) {
  const [period, setPeriod] = useState('agora');
  const nowHour = Number(hourInSp.format(now));
  if (periods && !periodsOf(periods, nowHour, !!periods[period].tomorrow).includes(period)) setPeriod('agora');
  return { period, setPeriod, nowHour };
}
