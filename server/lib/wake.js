/** O despertador nunca adianta mais que isto; o celular começa a conferir antes desse limite. */
export const MAX_EARLY = 60;

/**
 * Quantos minutos o despertador adianta: o que a melhor rota com chuva leva a mais que a mais rápida.
 * `minutes` null = sem previsão: quem decide é o celular, com o que calculou ao marcar.
 */
export function wakeUp(trip, test = false) {
  const [best] = trip.routes;
  const fast = trip.routes.reduce((a, b) => (b.durationS < a.durationS ? b : a));
  const danger = [best, fast].some((r) => r.hazards.length);
  const minutes = trip.wet || danger ? Math.min(MAX_EARLY, Math.max(0, Math.round(best.durationS / 60) - Math.round(fast.durationS / 60))) : trip.wet === null ? null : 0;
  const title = trip.wet ? 'Chuva no caminho' : danger ? 'Alerta no caminho' : trip.wet === null ? 'Previsão fora do ar' : 'Sem chance alta de chuva';
  const go = best.legs ? `Vá de ${best.via}: saia às ${best.leaveAt} e chegue às ${best.arriveAt}, pelo horário programado.` : `${best.via ? `Vá por ${best.via}` : 'Caminho recomendado'}: ${Math.round(best.durationS / 60)} min, sem contar o trânsito.`;
  return { minutes, test, title: test ? `Teste: ${title.toLowerCase()}` : title, text: `${trip.reason} ${go}` };
}
