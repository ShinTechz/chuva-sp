/** Períodos do dia em hora local [início, fim) */
export const PERIODS = {
  agora: { label: 'Agora', nextHours: 3 },
  manha: { label: 'Manhã', start: 6, end: 12 },
  tarde: { label: 'Tarde', start: 12, end: 18 },
  noite: { label: 'Noite', start: 18, end: 24 },
  'amanha-manha': { label: 'Manhã', start: 6, end: 12, tomorrow: true },
  'amanha-tarde': { label: 'Tarde', start: 12, end: 18, tomorrow: true },
  'amanha-noite': { label: 'Noite', start: 18, end: 24, tomorrow: true },
};

/** Hora em que o período começa a valer: hoje, só depois das horas que "Agora" já cobre. Fora da faixa = já passou. */
export const periodStart = (p, nowHour) => (p.tomorrow ? p.start : Math.max(p.start, nowHour + PERIODS.agora.nextHours));
