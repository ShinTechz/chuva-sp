import { haversine } from './geo.js';
import { nearbyRain } from '../sources/cemaden.js';

/** Períodos do dia em hora local [início, fim) */
export const PERIODS = {
  agora: { label: 'Agora', nextHours: 3 },
  manha: { label: 'Manhã', start: 6, end: 12 },
  tarde: { label: 'Tarde', start: 12, end: 18 },
  noite: { label: 'Noite', start: 18, end: 24 },
};

/** Classificação de intensidade (mm/h), adaptada da convenção WMO */
export function rainClass(mm) {
  if (mm === null || mm === undefined) return 'sem-dado';
  if (mm < 0.2) return 'seco';
  if (mm < 2.5) return 'fraca';
  if (mm < 10) return 'moderada';
  if (mm < 50) return 'forte';
  return 'muito-forte';
}

/** "2026-12-16T06:00" (hora local, sem offset) -> { date, hour } */
const parts = (t) => ({ date: t.slice(0, 10), hour: Number(t.slice(11, 13)) });

/**
 * Escolhe a próxima ocorrência do período: hoje, se ainda não terminou; senão amanhã.
 * nowLocal = "YYYY-MM-DDTHH:MM" na hora local da região.
 */
export function periodWindow(hours, periodId, nowLocal) {
  const p = PERIODS[periodId];
  if (!p) throw new Error('período inválido');
  const now = parts(nowLocal);
  if (p.nextHours) {
    // "Agora": a hora corrente e as próximas, mesmo virando o dia
    const key = `${now.date}T${String(now.hour).padStart(2, '0')}:00`;
    const i = hours.findIndex((h) => h.time === key);
    const slice = i < 0 ? [] : hours.slice(i, i + p.nextHours);
    return { periodId, label: p.label, date: now.date, day: 'próximas 3 h', hours: slice };
  }
  const dates = [...new Set(hours.map((h) => parts(h.time).date))].sort();
  const today = dates.find((d) => d === now.date) ?? dates[0];
  const useToday = now.hour < p.end;
  const date = useToday ? today : dates[dates.indexOf(today) + 1];
  const slice = hours.filter((h) => {
    const x = parts(h.time);
    return x.date === date && x.hour >= p.start && x.hour < p.end;
  });
  return { periodId, label: p.label, date, day: useToday ? 'hoje' : 'amanhã', hours: slice };
}

const LEVELS = ['nenhum', 'baixo', 'medio', 'alto'];
const bump = (lvl) => LEVELS[Math.min(LEVELS.length - 1, LEVELS.indexOf(lvl) + 1)];

/**
 * Risco previsto num ponto para uma janela de horas. Heurística transparente:
 *  - pico >= 15 mm/h ou soma >= 30 mm -> alto
 *  - pico >= 8 mm/h  ou soma >= 15 mm -> médio
 *  - pico >= 3 mm/h  ou soma >= 5 mm  -> baixo
 *  - ponto sensível à maré + hora de chuva moderada (>= 2,5 mm/h) a até 1 h de uma hora de maré alta -> sobe um nível
 *    (a água da chuva escoa pior com a maré cheia; chuva fora da preamar não conta)
 *  - probabilidade máxima < 30% -> desce para no máximo "baixo"
 * É uma estimativa nossa, não calibrada com histórico. A interface diz isso.
 */
export function forecastRisk(point, rainHours, tideHours, tideHigh) {
  const vals = rainHours.map((h) => h.precipitation ?? 0);
  const peak = vals.length ? Math.max(...vals) : 0;
  const sum = vals.reduce((a, b) => a + b, 0);
  const prob = Math.max(0, ...rainHours.map((h) => h.probability ?? 0));
  let level = 'nenhum';
  const reasons = [];
  if (peak >= 15 || sum >= 30) level = 'alto';
  else if (peak >= 8 || sum >= 15) level = 'medio';
  else if (peak >= 3 || sum >= 5) level = 'baixo';
  if (level !== 'nenhum') reasons.push(`chuva prevista: pico ${peak.toFixed(1)} mm/h, total ${sum.toFixed(1)} mm`);

  const tidePeak = tideHours.length ? Math.max(...tideHours.map((h) => h.level ?? -Infinity)) : null;
  const hourN = (t) => Date.parse(`${t}:00Z`) / 3_600_000;
  const highHours = tideHigh === null ? [] : tideHours.filter((h) => h.level !== null && h.level >= tideHigh && h.time).map((h) => hourN(h.time));
  const tideIsHigh = highHours.length > 0;
  const rainAtHighTide = rainHours.some((h) => (h.precipitation ?? 0) >= 2.5 && h.time && highHours.some((t) => Math.abs(t - hourN(h.time)) <= 1));
  if (point.tideSensitive && rainAtHighTide) {
    level = bump(level);
    reasons.push(`maré alta na janela (${tidePeak.toFixed(2)} m)`);
  }
  if (prob > 0 && prob < 30 && LEVELS.indexOf(level) > 1) {
    level = 'baixo';
    reasons.push(`probabilidade baixa (${prob}%)`);
  }
  return { level, peak: +peak.toFixed(1), sum: +sum.toFixed(1), probability: prob, tideHigh: tideIsHigh, reasons };
}

/**
 * Situação agora: alagado se houver relato recente de água alta perto,
 * ou se um pluviômetro próximo mediu chuva muito forte na última hora.
 */
export function liveStatus(point, reports, stations, now = Date.now()) {
  const near = reports.filter(
    (r) => r.expiresAt > now && haversine(point.coords, [r.lon, r.lat]) <= point.radiusM + 150,
  );
  const flooded = near.filter((r) => r.water === 'alagado' || r.water === 'intransitavel');
  const dry = near.filter((r) => r.water === 'seco');
  if (flooded.length > dry.length && flooded.length) {
    return { flooded: true, by: 'relatos', heavy: null, detail: `${flooded.length} relato(s) de alagamento nas últimas horas` };
  }
  // Pluviômetro não mede água na rua: chuva muito forte perto só aumenta o risco (ver buildHazards)
  const g = nearbyRain(stations || [], point.coords, 2000);
  const heavy = g && (g.acc.h1 ?? 0) >= 20 ? { name: g.name, h1: g.acc.h1, km: +(g.distanceM / 1000).toFixed(1) } : null;
  return { flooded: false, by: null, heavy, detail: near.length ? `${near.length} relato(s) sem alagamento` : null };
}

/** Junta previsão, maré, medições e relatos num status por ponto */
export function buildHazards({ region, forecast, tide, gauges, reports, periodId, nowLocal, now = Date.now() }) {
  return region.floodPoints.map((p) => {
    const zone = forecast?.zones?.[p.zone] || Object.values(forecast?.zones || {})[0];
    const win = zone ? periodWindow(zone.hours, periodId, nowLocal) : null;
    const tideWin = tide && win ? tide.hours.filter((h) => h.time.slice(0, 10) === win.date && win.hours.some((x) => x.time === h.time)) : [];
    const risk = win ? forecastRisk(p, win.hours, tideWin, tide?.highThreshold ?? null) : { level: 'nenhum', reasons: ['previsão indisponível'] };
    const live = liveStatus(p, reports, gauges?.stations, now);
    if (periodId === 'agora' && live.heavy) {
      risk.level = 'alto';
      risk.measured = live.heavy;
      risk.reasons.push(`medido: ${live.heavy.h1} mm na última hora em ${live.heavy.name} (${live.heavy.km} km)`);
    }
    const status = live.flooded ? 'alagado' : risk.level === 'medio' || risk.level === 'alto' ? 'risco' : 'normal';
    return {
      id: p.id,
      name: p.name,
      detail: p.detail,
      neighborhood: p.neighborhood,
      coords: p.coords,
      radiusM: p.radiusM,
      kind: 'historico',
      evidence: p.evidence,
      status,
      risk,
      live,
    };
  });
}

/** Hora local atual "YYYY-MM-DDTHH:MM" num fuso */
export function nowLocalIn(timezone, date = new Date()) {
  const f = new Intl.DateTimeFormat('sv-SE', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
  return f.format(date).replace(' ', 'T');
}
