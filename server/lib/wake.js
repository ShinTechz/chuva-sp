/** O despertador nunca adianta mais que isto; o celular começa a conferir antes desse limite. */
export const MAX_EARLY = 60;

/**
 * Quanto a chuva tira da velocidade média: até 13% (fraca) e até 16% (forte) em via expressa, da agência federal de rodovias dos EUA.
 * https://ops.fhwa.dot.gov/weather/q1_roadimpact.htm. Usamos o maior valor da faixa, porque aqui atrasar custa mais que adiantar.
 */
const SLOWER = { rain: 0.13, heavy: 0.16 };
const slowMin = ({ rainMin, heavyMin }) => (rainMin - heavyMin) * (1 / (1 - SLOWER.rain) - 1) + heavyMin * (1 / (1 - SLOWER.heavy) - 1);

/**
 * `base`: minutos da rota mais rápida sem chuva. `minutes`: quanto o despertador adianta, que é o desvio da melhor rota com chuva mais o que se perde dirigindo no molhado.
 * `planned`: a rota com que o celular marcou a hora. Com trânsito, vale a diferença para ela; nunca toca depois do combinado.
 * `minutes` null = sem previsão: vale a última conta que o celular guardou.
 */
export function wakeUp(trip, { test = false, mode = 'auto', planned = 0 } = {}) {
  const [best] = trip.routes;
  const fast = trip.routes.reduce((a, b) => (b.durationS < a.durationS ? b : a));
  const danger = [best, fast].some((r) => r.hazards.length);
  const slow = trip.wet && mode === 'auto' && best.rain ? Math.round(slowMin(best.rain)) : 0;
  const base = Math.round(fast.durationS / 60);
  const jam = trip.traffic && planned > 0;
  const early = Math.min(MAX_EARLY, Math.max(0, Math.round(best.durationS / 60) - (jam ? planned : base) + slow));
  const minutes = trip.wet || danger ? early : trip.wet === null ? null : jam ? early : 0;
  const title = trip.wet ? 'Chuva no caminho' : danger ? 'Alerta no caminho' : trip.wet === null ? 'Previsão fora do ar' : minutes ? 'Trânsito mais lento' : 'Sem chance alta de chuva';
  const go = best.legs ? `Vá de ${best.via}: saia às ${best.leaveAt} e chegue às ${best.arriveAt}, pelo horário programado.` : `${best.via ? `Vá por ${best.via}` : 'Caminho recomendado'}: ${Math.round(best.durationS / 60)} min, ${trip.traffic ? 'com o trânsito previsto para o horário (TomTom)' : 'sem contar o trânsito'}.`;
  const wetRoad = slow ? ` Contei ${slow} min a mais para dirigir na chuva.` : '';
  const from = trip.backup ? ' Previsão reserva do MET Norway.' : '';
  return { minutes, base, traffic: !!trip.traffic, test, title: test ? `Teste: ${title.toLowerCase()}` : title, text: `${trip.reason} ${go}${wetRoad}${from}` };
}
