import { haversine } from './geo.js';
import { nearbyRain } from '../sources/cemaden.js';
import { HEAVY } from './zones.js';
import { PERIODS, periodStart } from './periods.js';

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
 * Horas do período no dia escolhido. Período de hoje que já passou volta sem horas, nunca pula para amanhã.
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
  const date = p.tomorrow ? new Date(Date.parse(`${now.date}T00:00Z`) + 86400_000).toISOString().slice(0, 10) : now.date;
  const start = periodStart(p, now.hour);
  const slice = hours.filter((h) => { const x = parts(h.time); return x.date === date && x.hour >= start && x.hour < p.end; });
  return { periodId, label: p.label, date, day: p.tomorrow ? 'amanhã' : 'hoje', hours: slice };
}

/** Situação agora: alagado só com relato recente de água alta perto. Pluviômetro mede chuva, não água na rua: entra como chuva forte. */
export function liveStatus(point, reports, stations, now = Date.now()) {
  const near = reports.filter(
    (r) => r.expiresAt > now && haversine(point.coords, [r.lon, r.lat]) <= point.radiusM + 150,
  );
  const flooded = near.filter((r) => r.water === 'alagado' || r.water === 'intransitavel');
  const dry = near.filter((r) => r.water === 'seco');
  if (flooded.length > dry.length && flooded.length) {
    return { flooded: true, by: 'relatos', heavy: null, detail: `${flooded.length} relato(s) de alagamento nas últimas horas` };
  }
  const g = nearbyRain(stations || [], point.coords, 3000);
  const heavy = g && g.acc.h1 >= HEAVY ? { name: g.name, h1: g.acc.h1, at: g.lastReadingAt, km: +(g.distanceM / 1000).toFixed(1) } : null;
  return { flooded: false, by: null, heavy, detail: near.length ? `${near.length} relato(s) sem alagamento` : null };
}

/**
 * Relato de alagamento longe de qualquer ponto conhecido vira um ponto próprio,
 * para a rota desviar também onde não há histórico cadastrado.
 */
export function reportHazards(reports, points = [], now = Date.now()) {
  return reports
    .filter((r) => (r.water === 'alagado' || r.water === 'intransitavel') && r.expiresAt > now)
    .filter((r) => !points.some((p) => haversine(p.coords, [r.lon, r.lat]) <= p.radiusM + 150))
    .map((r) => ({
      id: `relato-${r.id}`, name: 'Rua alagada (relato)', detail: 'Marcada por quem está no local', neighborhood: '',
      coords: [r.lon, r.lat], radiusM: 80, kind: 'relato', evidence: [], status: 'alagado',
      risk: {}, live: { flooded: true, by: 'relatos', heavy: null, detail: 'Relato de alagamento nas últimas horas' },
    }));
}

/** Junta previsão, medições e relatos num status por ponto. `risco` = já alagou e tem chuva forte (10 mm/h, OMM) medida ou prevista. */
export function buildHazards({ region, forecast, gauges, reports, periodId, nowLocal, now = Date.now() }) {
  const known = region.floodPoints.map((p) => {
    const zone = forecast?.zones?.[p.zone] || Object.values(forecast?.zones || {})[0];
    const win = zone ? periodWindow(zone.hours, periodId, nowLocal) : null;
    const live = liveStatus(p, reports, gauges?.stations, now);
    const risk = { peak: win?.hours.length ? +Math.max(...win.hours.map((h) => h.precipitation ?? 0)).toFixed(1) : null };
    if (periodId === 'agora' && live.heavy) risk.measured = live.heavy;
    const status = live.flooded ? 'alagado' : risk.measured || risk.peak >= HEAVY ? 'risco' : 'normal';
    return {
      id: p.id,
      name: p.name,
      detail: p.detail,
      neighborhood: p.neighborhood,
      coords: p.coords,
      radiusM: p.radiusM,
      poly: p.poly,
      line: p.line,
      kind: 'historico',
      evidence: p.evidence,
      status,
      risk,
      live,
    };
  });
  return [...known, ...reportHazards(reports, region.floodPoints, now)];
}

/** Hora local atual "YYYY-MM-DDTHH:MM" num fuso */
export function nowLocalIn(timezone, date = new Date()) {
  const f = new Intl.DateTimeFormat('sv-SE', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
  return f.format(date).replace(' ', 'T');
}
