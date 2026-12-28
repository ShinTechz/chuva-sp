import { fetchJson, SourceError } from '../lib/http.js';

/** Avisos oficiais do INMET em vigor ou previstos, no país todo. */
export async function getAlerts() {
  const r = await fetchJson('INMET', 'https://apiprevmet3.inmet.gov.br/avisos/ativos', { timeoutMs: 20_000 });
  if (!Array.isArray(r?.hoje)) throw new SourceError('INMET', 'formato inesperado (esperava "hoje")');
  // o mesmo aviso pode vir em "hoje" e em "futuro"
  const unique = new Map([...r.hoje, ...(r.futuro || [])].map((a) => [a.id_aviso, a]));
  return [...unique.values()].map((a) => ({
    id: a.id_aviso, title: a.descricao, severity: a.severidade, color: a.aviso_cor,
    start: a.inicio, end: a.fim, risks: [].concat(a.riscos || []).join(' ').trim(), closed: !!a.encerrado,
    ibge: String(a.geocodes || '').split(',').map(Number),
  }));
}

const WEATHER = /calor|chuva|tempestade|granizo|vendaval|ciclone|alagamento/i;

/** Avisos de chuva e de calor de uma cidade, em vigor ou que começam em até 48 h. Horários locais "YYYY-MM-DD HH:MM". */
export function alertsFor(alerts, ibge, nowLocal) {
  const now = nowLocal.replace('T', ' ');
  const soon = new Date(Date.parse(`${nowLocal}:00Z`) + 48 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');
  return (alerts || []).filter((a) => !a.closed && WEATHER.test(a.title) && a.ibge.includes(ibge) && String(a.end) >= now && String(a.start) <= soon)
    .sort((a, b) => String(a.start).localeCompare(String(b.start)))
    .map(({ id, title, severity, color, start, end, risks }) => ({ id, title, severity, color, start, end, risks }));
}
