import { config } from '../config.js';
import { fetchJson } from '../lib/http.js';
import { decodePolyline6 } from '../lib/geo.js';

// Ônibus, metrô e trem pelo Transitous: junta as tabelas de horário abertas (ARTESP e SPTrans, em São Paulo).
// São horários programados: ninguém publica a posição dos ônibus daqui. Regras de uso: https://transitous.org/api/
const RAIL = /SUBWAY|RAIL|METRO|TRAM|FUNICULAR/;
const hhmm = (iso) => new Date(Date.parse(iso) - 3 * 3600_000).toISOString().slice(11, 16);
const place = (p, end) => (p.name === 'START' || p.name === 'END' ? end : p.name.split(/, (?:Santos|São Paulo|\d{5})/)[0].replace(/, \S+ - SP.*$/, ''));

/** Um trajeto do Transitous no formato das rotas do app. `durationS` conta a espera desde `when`, como a pessoa sente; com `by`, da saída até a hora de chegar. */
export function fromItinerary(it, when, by = 0) {
  const coords = [], steps = [], streets = [];
  const legs = it.legs.map((l) => {
    const line = decodePolyline6(l.legGeometry?.points || ''), ride = l.mode !== 'WALK';
    const at = Math.max(0, coords.length - 1);
    coords.push(...line);
    if (!RAIL.test(l.mode) && line.length) streets.push(line); // enchente na rua não para o metrô
    const leg = { walk: !ride, rail: RAIL.test(l.mode), name: ride ? l.routeShortName || l.routeLongName || 'Linha' : null, headsign: l.headsign || null, from: place(l.from, 'a partida'), to: place(l.to, 'o destino'), start: hhmm(l.startTime), end: hhmm(l.endTime), min: Math.round(l.duration / 60), stops: ride ? (l.intermediateStops?.length || 0) + 1 : 0 };
    steps.push({ at, type: ride ? 'ride' : 'walk', distanceM: 0, text: ride ? `Pegue ${leg.name}${leg.headsign ? `, sentido ${leg.headsign}` : ''}, às ${leg.start}, em ${leg.from}` : `Vá a pé até ${leg.to}` });
    if (ride) steps.push({ at: coords.length - 1, type: 'off', distanceM: 0, text: `Desça em ${leg.to}` });
    return leg;
  });
  steps.push({ at: coords.length - 1, type: 4, distanceM: 0, text: 'Você chegou ao destino' });
  const names = legs.filter((l) => !l.walk).map((l) => l.name);
  return { coords, streets, steps, legs, leaveAt: hhmm(it.startTime), arriveAt: hhmm(it.endTime), durationS: Math.round((by ? by - Date.parse(it.startTime) : Date.parse(it.endTime) - when) / 1000), distanceM: 0, roads: names.length ? [[names.join(' + '), 1]] : [] };
}

/** Baldeação dentro da estação vem sem desenho, e o trajeto vale. */
export const usable = (it) => it.legs.some((l) => l.mode !== 'WALK') && it.legs.every((l) => l.mode === 'WALK' || l.legGeometry?.points);

/** Trajetos saindo a partir de `start` (hora local de São Paulo) ou, com `by`, chegando até esse instante (ms). Lista vazia = nenhuma linha com horário aberto. */
export async function transitTrips(from, to, start, by = 0) {
  const when = Date.parse(`${start}:00-03:00`);
  const q = new URLSearchParams({ fromPlace: `${from[1]},${from[0]}`, toPlace: `${to[1]},${to[0]}`, time: new Date(by || when).toISOString(), numItineraries: '5', ...(by && { arriveBy: 'true' }) });
  const r = await fetchJson('Transitous', `${config.transit}/plan?${q}`, { timeoutMs: 20_000, retries: 1 });
  return (r.itineraries || []).filter((it) => usable(it) && (!by || Date.parse(it.endTime) <= by)).map((it) => fromItinerary(it, when, by));
}
