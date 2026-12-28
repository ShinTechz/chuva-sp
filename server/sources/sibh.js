import { fetchJson, SourceError } from '../lib/http.js';
import { CLOCK_MS } from './cemaden.js';
import { cityName, idOfIbge } from '../regions/index.js';

// SIBH, do SP Águas (governo do estado): pluviômetros e nível dos rios de SP Águas, SABESP, SAISP, ANA e CEMADEN.
const API = 'https://cth.daee.sp.gov.br/sibh/api/v2/measurements/now';
const RAIN = 2, LEVEL = 1;
const now = async (type, hours) => {
  const r = await fetchJson('SP Águas', `${API}?station_type_id=${type}&hours=${hours}`, { timeoutMs: 20_000, retries: 1 });
  if (!Array.isArray(r?.measurements)) throw new SourceError('SP Águas', 'formato inesperado (esperava lista)');
  return r.measurements;
};
export const getRain = (hours) => now(RAIN, hours);
export const getLevels = () => now(LEVEL, 0.5);

/** "Santos (Captação Jurubatuba)" -> "Captação Jurubatuba" */
const shortName = (s) => /^[^(]+\((.+)\)\s*$/.exec(s)?.[1].trim() || String(s || '').trim();
const place = (m) => ({ id: `sp-${m.station_prefix_id}`, name: shortName(m.station_name), city: cityName(idOfIbge(m.cod_ibge)) || '', ibge: Number(m.cod_ibge), coords: [Number(m.longitude), Number(m.latitude)], owner: m.station_owner, lastReadingAt: m.max_date });
const fresh = (m, staleMin, at) => { const age = at - Date.parse(m.max_date); return age <= staleMin * 60_000 && age > -CLOCK_MS; };

/** Pluviômetros que o CEMADEN não tem. `h1` e `h24` = medições somadas em cada janela, no formato das estações do CEMADEN. */
export function rainStations(h1, h24, staleMin, at = Date.now()) {
  const day = new Map((h24 || []).map((m) => [m.station_prefix_id, m.value]));
  const best = new Map(); // a mesma estação aparece em nome de dois órgãos: fica a leitura mais nova
  for (const m of h1) {
    if (m.station_owner === 'CEMADEN' || /radar/i.test(m.station_name)) continue; // "Precipitação Radar" é estimativa, não pluviômetro
    if (!(m.value >= 0 && m.value < 300) || !fresh(m, staleMin, at)) continue;
    if (Number(m.qtd) * Number(m.measurement_gap) < 30) continue; // menos de meia hora coberta não diz "última hora"
    const key = `${(+m.latitude).toFixed(3)},${(+m.longitude).toFixed(3)}`, old = best.get(key);
    if (!old || m.max_date > old.max_date) best.set(key, m);
  }
  return [...best.values()].map((m) => {
    const d = day.get(m.station_prefix_id);
    return { ...place(m), online: true, acc: { h1: +m.value.toFixed(1), h24: d >= 0 && d < 1000 ? +d.toFixed(1) : null } };
  });
}

const STATES = ['normal', 'atencao', 'alerta', 'emergencia', 'acima'];
/** Rios com cota oficial de transbordamento. `cotas[id]` = [atenção, alerta, emergência, transbordamento], em cm. Vale o menor nível dos últimos 30 min: um pico falso do sensor não vira alerta. */
export function riverStations(levels, cotas, staleMin, at = Date.now()) {
  return levels.flatMap((m) => {
    const c = cotas[m.station_prefix_id];
    if (!c || !Number.isFinite(m.min_value) || !fresh(m, staleMin, at)) return [];
    const state = STATES[c.findLastIndex((x) => x !== null && m.min_value >= x) + 1];
    return [{ ...place(m), state, leftM: +((c[3] - m.min_value) / 100).toFixed(2) }];
  });
}

const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
/** O CEMADEN não publica onde fica cada estação; o SIBH publica. Casa por cidade e nome; sem par, fica a posição aproximada. */
export function exactPositions(stations, h1) {
  const pos = new Map((h1 || []).filter((m) => m.station_owner === 'CEMADEN').map((m) => [`${Number(m.cod_ibge)}|${fold(shortName(m.station_name))}`, [Number(m.longitude), Number(m.latitude)]]));
  return stations.map((s) => { const c = pos.get(`${s.ibge}|${fold(s.name)}`); return { ...s, city: cityName(idOfIbge(s.ibge)) || s.city, ...(c && { coords: c, positionPrecision: 'exata' }) }; });
}
