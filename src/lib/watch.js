import { haversine, pointLineDistance } from '../../server/lib/geo.js';

// Classes da Organização Meteorológica Mundial para a chuva em 1 hora
const LIMITS = [2.5, 10, 50];
export const RAIN_CLASS = ['fraca', 'moderada', 'forte', 'violenta'];
export const rainClass = (mm) => LIMITS.filter((x) => mm >= x).length;
const FRESH_MS = 45 * 60_000; // leitura velha não vira aviso
const RECENT_MS = 20 * 60_000; // estação mede a cada 10 min e a leitura leva uns minutos para ser publicada
const RIVER = { alerta: 1, emergencia: 2, acima: 3 };

/**
 * O que dá para afirmar de uma área: conta só leituras recentes, mais as que mediram chuva (não some chuva medida).
 * Sem nenhuma recente, usa todas. `at` é a leitura mais antiga da conta: "atualizado há X" vale para todas.
 */
export function areaRain(stations, now = Date.now()) {
  const online = stations.filter((s) => s.online);
  const wet = online.filter((s) => (s.acc.h1 ?? 0) > 0);
  const fresh = online.filter((s) => now - Date.parse(s.lastReadingAt) <= RECENT_MS);
  const used = fresh.length ? [...new Set([...fresh, ...wet])] : online;
  return { n: used.length, wet: wet.length, at: used.map((s) => s.lastReadingAt).sort()[0] ?? null };
}

/** Distância em metros até um lugar vigiado: { where, coords } (ponto) ou { where, line } (rota). */
const distance = (p, s) => (s.line ? pointLineDistance(p, s.line) : haversine(p, s.coords));
const nearest = (p, spots) => spots.map((s) => ({ where: s.where, m: distance(p, s), max: s.maxM })).filter((x) => x.m <= x.max).sort((a, b) => a.m - b.m)[0];

/**
 * Avisos de chuva medida que apertou perto de um lugar vigiado. `before` = estações da leitura anterior (Map).
 * Subiu de classe e chegou a moderada ou mais: avisa. Sem leitura anterior, só avisa se já está forte.
 */
export function rainWarnings(stations, before, spots, now = Date.now()) {
  return stations.flatMap((s) => {
    const cls = rainClass(s.acc.h1 ?? 0);
    if (!s.online || !cls || now - Date.parse(s.lastReadingAt) > FRESH_MS) return [];
    const old = before?.get(s.id);
    if (cls <= (old ? rainClass(old.acc.h1 ?? 0) : 1)) return [];
    const near = nearest(s.coords, spots);
    return near ? [{ key: `${s.id}:${cls}`, id: s.id, kind: 'rain', cls, name: s.name, city: s.city, coords: s.coords, h1: s.acc.h1, was: old?.acc.h1 ?? null, at: s.lastReadingAt, where: near.where, km: near.m / 1000 }] : [];
  }).sort((a, b) => b.cls - a.cls || a.km - b.km);
}

/** Rio perto que passou da cota oficial de alerta, emergência ou transbordamento. */
export function riverWarnings(rivers, spots, now = Date.now()) {
  return rivers.flatMap((r) => {
    if (!RIVER[r.state] || now - Date.parse(r.lastReadingAt) > 90 * 60_000) return [];
    const near = nearest(r.coords, spots);
    return near ? [{ key: `${r.id}:${r.state}`, id: r.id, kind: 'river', cls: RIVER[r.state], state: r.state, name: r.name, city: r.city, coords: r.coords, at: r.lastReadingAt, where: near.where, km: near.m / 1000 }] : [];
  }).sort((a, b) => b.cls - a.cls || a.km - b.km);
}
