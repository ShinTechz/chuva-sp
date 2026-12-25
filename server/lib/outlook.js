// Resposta única da tela inicial: junta calor e chuva das próximas 24 h em frases com horário.
// Usa o pior ponto da cidade em cada hora, então um bairro pode estar um pouco melhor.

/** Faixas de sensação térmica (°C), as mesmas das zonas do mapa. */
export const HEAT = [
  { min: 41, id: 'extremo', label: 'Calor extremo' },
  { min: 32, id: 'forte', label: 'Calor forte' },
  { min: 27, id: 'moderado', label: 'Calor' },
];
export const heatLevel = (feels) => (feels === null || feels === undefined ? null : HEAT.find((h) => feels >= h.min) || null);

const RAIN_MIN = 0.2; // mm/h
const rainName = (mm) => (mm < 2.5 ? 'fraca' : mm < 10 ? 'moderada' : mm < 50 ? 'forte' : 'muito forte');
const max = (list) => { const v = list.filter((x) => x !== null && x !== undefined); return v.length ? Math.max(...v) : null; };

/** Próximas `n` horas a partir da hora corrente, com o pior valor entre as zonas da cidade. */
export function outlookHours(forecast, nowLocal, n = 24) {
  const zones = Object.values(forecast?.zones || {});
  if (!zones.length) return [];
  const start = `${nowLocal.slice(0, 13)}:00`;
  const i = zones[0].hours.findIndex((h) => h.time === start);
  if (i < 0) return [];
  return zones[0].hours.slice(i, i + n).map(({ time }) => {
    const at = zones.map((z) => z.hours.find((h) => h.time === time)).filter(Boolean);
    const feels = max(at.map((h) => h.feels));
    // arredonda aqui para o texto, a cor e a faixa concordarem com o número que aparece
    return { time, feels: feels === null ? null : Math.round(feels), precipitation: max(at.map((h) => h.precipitation)), probability: max(at.map((h) => h.probability)) };
  });
}

const hourNumber = (t) => Number(t.slice(11, 13));
const nextHour = (t) => new Date(Date.parse(`${t}:00Z`) + 3_600_000).toISOString().slice(0, 16);

/** Primeira sequência de horas seguidas que atende à condição. */
function firstRun(hours, test) {
  const a = hours.findIndex(test);
  if (a < 0) return null;
  let b = a;
  while (b + 1 < hours.length && test(hours[b + 1])) b++;
  return { hours: hours.slice(a, b + 1), startsNow: a === 0, from: hours[a].time, to: nextHour(hours[b].time) };
}

/** { tone, title, lines } ou null sem previsão. */
export function buildAnswer(hours) {
  if (!hours.length) return null;
  const today = hours[0].time.slice(0, 10);
  const day = (t) => (t.slice(0, 10) === today ? '' : 'amanhã ');
  const at = (t) => { const h = hourNumber(t); return `${day(t)}${h === 0 ? 'à meia-noite' : h === 1 ? 'à 1h' : `às ${h}h`}`; };
  // a sequência que chega ao fim da previsão não termina ali: só não sabemos além disso
  const end = nextHour(hours.at(-1).time);
  const until = (t) => (t === end ? `pelas próximas ${hours.length} h` : hourNumber(t) === 0 ? 'até meia-noite' : day(t) ? `até ${at(t)}` : `até ${hourNumber(t)}h`);
  const span = (r) => (r.startsNow ? until(r.to) : `${day(r.from)}das ${hourNumber(r.from)}h às ${hourNumber(r.to)}h`);

  const wet = firstRun(hours, (h) => (h.precipitation ?? 0) >= RAIN_MIN);
  const rainPeak = wet ? Math.max(...wet.hours.map((h) => h.precipitation)) : 0;
  const rainText = wet ? `Chuva ${rainName(rainPeak)} ${span(wet)}` : null;
  const prob = hours.reduce((a, h) => ((h.probability ?? 0) > (a.probability ?? 0) ? h : a));
  const rainLine = wet
    ? `${rainText}, até ${rainPeak.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mm/h.`
    : (prob.probability ?? 0) >= 40 ? `Pode chover: ${prob.probability}% de chance ${at(prob.time)}.` : 'Sem chuva prevista nas próximas 24 h.';

  const known = hours.filter((h) => h.feels !== null);
  const hot = known.length ? known.reduce((a, h) => (h.feels > a.feels ? h : a)) : null;
  const level = hot && heatLevel(hot.feels);
  const heatRun = level && firstRun(hours, (h) => h.feels !== null && h.feels >= level.min);
  const heatText = level && `${level.label} ${span(heatRun)}`;
  const heatLine = hot && `Sensação de até ${Math.round(hot.feels)}° ${at(hot.time)}.`;
  const cool = level && level.id !== 'moderado' ? known.reduce((a, h) => (h.feels < a.feels ? h : a)) : null;
  const coolLine = cool && `Horário menos quente: ${at(cool.time)}.`;

  // "extremo até 14h" sozinho parece que refresca às 14h: diz até quando o calor forte continua
  const strong = HEAT.find((h) => h.id === 'forte');
  const after = level?.id === 'extremo' && known.length === hours.length ? firstRun(hours.slice(hours.findIndex((h) => h.time === heatRun.from)), (h) => h.feels >= strong.min) : null;
  const afterLine = after && after.to > heatRun.to ? `Calor forte continua ${until(after.to)}.` : null;

  const lines = (...l) => l.filter(Boolean);
  if (wet && rainPeak >= 10) return { tone: 'chuva', title: rainText, lines: lines(`Até ${rainPeak.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mm/h.`, level && level.id !== 'moderado' ? `${heatText}.` : null, heatLine) };
  if (level && level.id !== 'moderado') return { tone: `calor-${level.id}`, title: heatText, lines: lines(heatLine, afterLine, coolLine, rainLine) };
  if (wet) return { tone: 'chuva', title: rainText, lines: lines(`Até ${rainPeak.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mm/h.`, heatLine) };
  return { tone: 'ok', title: 'Sem alerta de chuva ou calor', lines: lines(heatLine, rainLine) };
}
