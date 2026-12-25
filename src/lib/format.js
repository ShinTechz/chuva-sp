export const RAIN_LABEL = { nao: 'Sem chuva agora', fraca: 'Chuva fraca', forte: 'Chuva forte' };
export const WATER_LABEL = { seco: 'Rua seca', pocas: 'Poças, dá para passar', alagado: 'Alagado', intransitavel: 'Intransitável' };
export const STATUS_LABEL = { alagado: 'Alagado', risco: 'Pode alagar', normal: 'Tranquilo' };
export const CLASS_LABEL = { seco: 'Sem chuva', fraca: 'Fraca', moderada: 'Moderada', forte: 'Forte', 'muito-forte': 'Muito forte', 'sem-dado': 'Sem dado' };

const rtf = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' });
/** "há 3 minutos" / "em 2 horas" a partir de um ISO */
export function relTime(iso, now = Date.now()) {
  if (!iso) return 'sem horário';
  const diff = (Date.parse(iso) - now) / 1000;
  if (!Number.isFinite(diff)) return 'sem horário';
  const abs = Math.abs(diff);
  if (abs < 45) return 'agora';
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  return rtf.format(Math.round(diff / 86400), 'day');
}

const hm = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
export const clock = (iso) => (iso ? hm.format(new Date(iso)) : '--:--');

export const hourOf = (localTime) => `${Number(localTime.slice(11, 13))}h`;
export const mm = (v) => (v === null || v === undefined ? '–' : `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mm`);
export const minutes = (s) => {
  const m = Math.max(1, Math.round(s / 60));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
};
export const km = (m) => (m < 1000 ? `${m} m` : `${(m / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`);

/** "3 registros em notícias, de 2019 a 2025" a partir das evidências do ponto (nada inventado). */
export function historyText(evidence) {
  const ev = evidence || [];
  if (!ev.length) return null;
  const years = [...new Set(ev.map((e) => e.date?.slice(0, 4)).filter(Boolean))].sort();
  const when = years.length > 1 ? `de ${years[0]} a ${years.at(-1)}` : `em ${years[0]}`;
  return `${ev.length} ${ev.length === 1 ? 'registro' : 'registros'} em notícias ${when}`;
}

/** Motivo curto do risco: "até 6,4 mm/h, maré alta" */
export function riskShort(h) {
  if (h.status === 'alagado') return h.live?.detail || 'Alagado agora';
  if (h.status !== 'risco') return h.neighborhood;
  const r = h.risk || {};
  const parts = [];
  if (r.measured) return `Medido: ${String(r.measured.h1).replace('.', ',')} mm na última hora a ${String(r.measured.km).replace('.', ',')} km`;
  if (Number.isFinite(r.peak)) parts.push(`previsão de até ${String(r.peak).replace('.', ',')} mm/h`);
  if (r.tideHigh) parts.push('com maré alta');
  return parts.length ? `Estimativa: ${parts.join(' ')}` : 'Estimativa';
}
