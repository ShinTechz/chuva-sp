/**
 * O que o despertador faz com a rota conferida de madrugada: acordar antes ou na hora normal, e o que dizer.
 * Sem previsão, acorda antes: perder a hora é pior do que perder alguns minutos de sono.
 */
export function wakeUp(trip, test = false) {
  const [best] = trip.routes;
  const fast = trip.routes.reduce((a, b) => (b.durationS < a.durationS ? b : a));
  const danger = [best, fast].some((r) => r.hazards.length);
  const title = trip.wet ? 'Chuva no caminho' : danger ? 'Alerta no caminho' : trip.wet === null ? 'Previsão fora do ar' : 'Sem chance alta de chuva';
  const go = `${best.via ? `Vá por ${best.via}` : 'Caminho recomendado'}: ${Math.round(best.durationS / 60)} min, sem contar o trânsito.`;
  return { early: trip.wet !== false || danger, test, title: test ? `Teste: ${title.toLowerCase()}` : title, text: `${trip.reason} ${go}` };
}
