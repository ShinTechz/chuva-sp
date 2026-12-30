import { config } from '../config.js';
import { fetchJson } from '../lib/http.js';

// Trânsito da TomTom sobre os caminhos que o Valhalla achou: típico do dia e da hora, mais o que ela sabe do momento.
// Regras de uso: sem guardar respostas (por isso a rota com trânsito não entra no cache) e sem usar na navegação passo a passo.
// https://docs.tomtom.com/legal/terms-and-conditions, https://docs.tomtom.com/routing-api/documentation/tomtom-maps/v1/calculate-route
const REST_MS = 60_000;
let restUntil = 0; // cota esgotada ou serviço fora: não faz cada rota esperar de novo
// shortcut: conta na memória e zera quando o servidor reinicia; guardar no banco se ele deixar de dormir
const PER_DAY = 640; // 20.000 consultas por mês no plano gratuito
let day = 0, used = 0;
/** Reserva `n` consultas da cota de hoje; falso se não couber. */
function spend(n) {
  const today = Math.floor(Date.now() / 86_400_000);
  if (today !== day) { day = today; used = 0; }
  if (used + n > PER_DAY) return false;
  used += n;
  return true;
}

export const hasTraffic = () => !!config.tomtomKey;

/** Segundos para percorrer `coords` saindo em `start` (hora local de SP) ou chegando até `by` (ms). */
async function timeOf({ coords, distanceM }, { start, by }) {
  const leave = Date.parse(`${start}:00-03:00`);
  const q = new URLSearchParams({ key: config.tomtomKey, traffic: 'true', travelMode: 'car', routeRepresentation: 'summaryOnly', reconstructionMode: 'track' });
  if (by) q.set('arriveAt', new Date(by).toISOString().slice(0, 19) + 'Z');
  else if (leave > Date.now() + 60_000) q.set('departAt', `${start}:00-03:00`);
  const at = ([lon, lat]) => `${lat.toFixed(6)},${lon.toFixed(6)}`;
  const r = await fetchJson('TomTom', `https://api.tomtom.com/routing/1/calculateRoute/${at(coords[0])}:${at(coords.at(-1))}/json?${q}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, timeoutMs: 8000, retries: 0,
    body: JSON.stringify({ supportingPoints: coords.map(([longitude, latitude]) => ({ latitude, longitude })) }),
  });
  const s = r.routes?.[0]?.summary;
  if (!(s?.travelTimeInSeconds > 0)) return null;
  // o traçado vem de outro mapa: se o comprimento não bate, ela mediu outro caminho
  if (Math.abs(s.lengthInMeters - distanceM) > Math.max(300, distanceM * 0.1)) return null;
  return s.travelTimeInSeconds;
}

/** As rotas com o tempo já no trânsito (`freeS` guarda o de rua livre), ou null se não veio: tempos com e sem trânsito não se comparam. Sai da lista a rota que a TomTom não reconheceu. */
export async function withTraffic(routes, when) {
  if (!hasTraffic() || Date.now() < restUntil || !spend(routes.length)) return null;
  try {
    const times = await Promise.all(routes.map((r) => timeOf(r, when)));
    const timed = routes.map((r, i) => ({ ...r, freeS: r.durationS, durationS: times[i] })).filter((r) => r.durationS);
    return timed.length ? timed : null;
  } catch (e) {
    console.warn('[chuva] trânsito:', e.message);
    // pedido recusado (4xx) é problema desta viagem, não do serviço: não desliga o trânsito dos outros
    if (!(e.status >= 400 && e.status < 500) || [401, 403, 408, 429].includes(e.status)) restUntil = Date.now() + REST_MS;
    return null;
  }
}
