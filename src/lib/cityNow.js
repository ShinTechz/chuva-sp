import { updated } from './format.js';
import { measuredNow, outlook } from './outlook.js';
import { areaRain } from './watch.js';

const fold = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** O que dá para dizer da cidade agora, juntando o medido, os relatos e a previsão. `at`: ponto da pessoa, ou null. */
export function cityNow({ city, cond, stations, at, now }) {
  const areaIbge = new Set((cond?.gauges?.stations || []).map((s) => s.ibge));
  const own = (s) => fold(s.city) === fold(city.name);
  const inCity = (s) => areaIbge.has(s.ibge) || own(s);
  const online = stations.filter((s) => s.online && inCity(s));
  // o topo fala da cidade: só os pluviômetros dela (os vizinhos ficam no card)
  const rain = areaRain(online.filter(own), now);
  const count = (status) => (cond?.hazards || []).filter((h) => h.status === status).length;
  const flooded = count('alagado'), streets = `${flooded} ${flooded === 1 ? 'rua alagada' : 'ruas alagadas'}`;
  const look = outlook(cond?.hourly);
  return {
    inCity, flooded, risky: count('risco'), online: online.length, near: areaRain(online, now),
    // a resposta curta: dá para sair? Rua alagada agora vem antes da previsão
    answer: flooded ? { ...look, tone: 'flood', icon: 'flood', title: `${streets} agora, por relato`, action: 'Trace a rota para desviar.' } : look,
    headline: flooded ? `${streets} (relato)`
      : rain.n ? `${!rain.wet ? 'Sem chuva' : rain.wet * 2 < rain.n ? 'Chuva em parte da cidade' : 'Chuva na cidade'}, ${updated(rain.at, now)}` : 'Chuva: sem medição',
    measured: measuredNow(stations, at || city.center),
    temp: cond?.weather?.temperature != null ? `${Math.round(cond.weather.temperature)}°` : null,
  };
}
