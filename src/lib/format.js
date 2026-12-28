export const RAIN_LABEL = { nao: 'Sem chuva agora', fraca: 'Chuva fraca', forte: 'Chuva forte' };
export const WATER_LABEL = { seco: 'Rua seca', pocas: 'Poças, dá para passar', alagado: 'Alagado', intransitavel: 'Intransitável' };
export const STATUS_LABEL = { alagado: 'Alagado', risco: 'Chuva forte', normal: 'Tranquilo' };
export const CLASS_LABEL = { seco: 'Sem chuva', fraca: 'Fraca', moderada: 'Moderada', forte: 'Forte', 'muito-forte': 'Muito forte', 'sem-dado': 'Sem dado' };

const rtf = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto', style: 'short' });
/** "há 3 min" / "em 2 h" a partir de um ISO */
export function relTime(iso, now = Date.now()) {
  if (!iso) return 'sem horário';
  const diff = (Date.parse(iso) - now) / 1000;
  if (!Number.isFinite(diff)) return 'sem horário';
  const abs = Math.abs(diff);
  if (abs < 45) return 'agora';
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute').replace('.', '');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour').replace('.', '');
  return rtf.format(Math.round(diff / 86400), 'day').replace('.', '');
}


const hm = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
export const clock = (iso) => (iso ? hm.format(new Date(iso)) : '--:--');

/** "atualizado há 9 min (14:20)": idade e hora da medição, não da consulta. A hora some depois de um dia, para não parecer de hoje. */
export const updated = (iso, now = Date.now()) => {
  const at = Date.parse(iso) || 0;
  return `atualizado ${relTime(iso, Math.max(now, at))}${at && now - at < 86400_000 ? ` (${clock(iso)})` : ''}`;
};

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
  // registro oficial (sem notícia): só a fonte e o ano
  if (!ev[0].date) return `${ev[0].source}${ev[0].year ? `, ${ev[0].year}` : ''}`;
  const years = [...new Set(ev.map((e) => e.date?.slice(0, 4)).filter(Boolean))].sort();
  const when = years.length > 1 ? `de ${years[0]} a ${years.at(-1)}` : `em ${years[0]}`;
  return `${ev.length} ${ev.length === 1 ? 'registro' : 'registros'} em notícias ${when}`;
}

/** Motivo do alerta: o que foi medido, onde e quando, ou o que está previsto. */
export function riskShort(h) {
  if (h.status === 'alagado') return h.live?.detail || 'Alagado agora';
  if (h.status !== 'risco') return h.neighborhood;
  const { measured: m, peak } = h.risk || {};
  if (m) return `Medido: ${mm(m.h1)} na última hora em ${m.name}, a ${String(m.km).replace('.', ',')} km, ${updated(m.at)}`;
  return `Previsão de até ${mm(peak)}/h`;
}
