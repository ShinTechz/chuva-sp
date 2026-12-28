import { haversine } from './geo.js';

// Régua única do app, só com limites publicados. As zonas do mapa são as faixas inteiras da nota.

/** interpola v numa tabela de limites: xs[i] vale nota i */
function grade(v, xs) {
  if (!(v > xs[0])) return 0;
  for (let i = 1; i < xs.length; i++) if (v <= xs[i]) return i - 1 + (v - xs[i - 1]) / (xs[i] - xs[i - 1]);
  return xs.length - 1;
}

/** Chuva forte na classificação da Organização Meteorológica Mundial: de 10 a 50 mm em uma hora (fraca até 2,5; moderada até 10). */
export const HEAVY = 10;
/** Nota da chuva por hora: 1 = fraca (0,2 mm, o mínimo que um pluviômetro registra), 2 = moderada, 3 = forte. */
export const rainScore = (mm) => grade(mm ?? 0, [0, 0.2, 2.5, HEAVY]);

/** Índice de calor do NWS (Rothfusz, com a fórmula simples abaixo de 80 °F). Entrada e saída em °C. */
export function heatIndex(tC, rh) {
  if (tC == null || rh == null) return null;
  const T = tC * 1.8 + 32;
  let hi = (0.5 * (T + 61 + (T - 68) * 1.2 + rh * 0.094) + T) / 2;
  if (hi >= 80) {
    hi = -42.379 + 2.04901523 * T + 10.14333127 * rh - 0.22475541 * T * rh - 0.00683783 * T * T - 0.05481717 * rh * rh
      + 0.00122874 * T * T * rh + 0.00085282 * T * rh * rh - 0.00000199 * T * T * rh * rh;
    if (rh < 13 && T >= 80 && T <= 112) hi -= ((13 - rh) / 4) * Math.sqrt((17 - Math.abs(T - 95)) / 17);
    else if (rh > 85 && T >= 80 && T <= 87) hi += ((rh - 85) / 10) * ((87 - T) / 5);
  }
  return +((hi - 32) / 1.8).toFixed(1);
}

/** Faixas do NWS: 27 °C cautela, 32 °C cautela extrema, 41 °C perigo. */
export const heatScore = (hi) => grade(hi ?? 0, [22, 27, 32, 41]);

const nearest = (points, coords, maxM = Infinity) => {
  let best = null, bd = maxM;
  for (const p of points) { const d = haversine(coords, p.coords); if (d < bd) { bd = d; best = p; } }
  return best;
};
export const addHours = (local, h) => new Date(Date.parse(`${local}:00Z`) + h * 3600_000).toISOString().slice(0, 16);
const hourAt = (point, local) => point?.hours.find((x) => x.time === `${local.slice(0, 13)}:00`);

/**
 * O que a pessoa enfrenta ao longo da rota, hora a hora: tempo sob chuva, sob chuva forte e sob calor forte.
 * grid = pontos com horas; gauges = estações online com posição (só valem na próxima hora); start = hora local da saída.
 */
export function exposure({ coords, durationS }, { grid, gauges = [], start, live = false }) {
  const out = { rainS: 0, heavyS: 0, heatS: 0, maxMm: 0, maxProb: 0, maxHeat: null, known: false };
  if (!grid?.length || coords.length < 2) return out;
  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + haversine(coords[i - 1], coords[i]));
  const total = cum.at(-1) || 1;
  const n = Math.min(60, Math.max(4, Math.ceil(total / 1000)));
  const step = durationS / n;
  let j = 0;
  for (let i = 0; i < n; i++) {
    const at = ((i + 0.5) / n) * total;
    while (j < cum.length - 1 && cum[j + 1] < at) j++;
    const p = coords[j];
    const etaH = ((i + 0.5) * step) / 3600;
    const h = hourAt(nearest(grid, p), addHours(start, etaH));
    if (!h) continue;
    out.known = true;
    const g = live && etaH < 1 ? nearest(gauges, p, 4000) : null;
    const mm = Math.max(h.precipitation ?? 0, g?.acc.h1 ?? 0);
    if (mm >= 0.2) out.rainS += step;
    if (mm >= HEAVY) out.heavyS += step;
    out.maxMm = Math.max(out.maxMm, mm);
    out.maxProb = Math.max(out.maxProb, h.probability ?? 0);
    if (h.heat != null) out.maxHeat = Math.max(out.maxHeat ?? -99, h.heat);
    if (heatScore(h.heat) >= 2) out.heatS += step;
  }
  for (const k of ['rainS', 'heavyS', 'heatS']) out[k] = Math.round(out[k]);
  return out;
}

/** Pior caso de saída dentro de um período: os pontos de risco também usam o pior momento dele. */
export function worstExposure(route, ctx, starts) {
  return starts.map((start) => exposure(route, { ...ctx, start })).filter((x) => x.known)
    .reduce((a, b) => (a ? { ...a, ...Object.fromEntries(['rainS', 'heavyS', 'heatS', 'maxMm', 'maxProb', 'maxHeat'].map((k) => [k, Math.max(a[k] ?? -99, b[k] ?? -99)])) } : b), null) || { known: false };
}

/**
 * Critério do app (decisão de produto, não medição) para pesar tempo contra registro de alagamento.
 * wetMm: na capital, dias com pico abaixo de 2 mm/h tiveram 3 ou mais alagamentos em 3 a 4% das vezes; de 2 mm/h para cima, em 24% ou mais
 * (docs/AUDITORIA-DADOS.md). likelyPct: "provável" na escala do serviço de meteorologia dos EUA.
 * detourS: quanto desvio vale cada registro a menos. Não é tempo parado: esse número não existe em fonte aberta.
 */
export const RULE = { wetMm: 2, likelyPct: 60, detourS: 5 * 60, maxDetourS: 12 * 60 };

/** Há chuva que justifique desviar? true, false ou null (sem previsão). */
export const isWet = (x) => (x?.known ? x.maxMm >= RULE.wetMm || x.maxProb >= RULE.likelyPct : null);

const count = (r, hazardsById, status) => (r.hazards || []).filter((id) => hazardsById.get(id)?.status === status).length;
/** Rua com relato de alagamento e lugar que já alagou com chuva forte vêm antes de tudo, nessa ordem. */
export const dangerOf = (r, hazardsById) => count(r, hazardsById, 'alagado') * 1e9 + count(r, hazardsById, 'risco') * 1e6;

/**
 * Ordem das rotas. Depois do perigo de agora (dangerOf): com chuva, cada registro de alagamento vale RULE.detourS de desvio;
 * sem chuva, vale o tempo, e o número de registros só desempata rotas com os mesmos minutos.
 */
export function routeCost(r, hazardsById, wet = false) {
  const places = r.places || 0;
  return dangerOf(r, hazardsById) + (wet ? r.durationS + places * RULE.detourS : Math.round(r.durationS / 60) * 60 + places * 0.01 + r.durationS * 1e-6);
}

const regs = (n) => (n ? `${n} ${n === 1 ? 'registro' : 'registros'} de alagamento` : 'nenhum registro de alagamento');

/** Uma frase: por que a primeira rota da lista é a recomendada. Compara só as rotas que a pessoa vê. */
export function reasonOf(routes, hazardsById, wet) {
  const best = routes[0], x = (routes.find((r) => isWet(r.exposure)) || best).exposure; // a chuva que decidiu pode estar na rota que ficou para trás
  const fast = routes.reduce((a, b) => (b.durationS < a.durationS ? b : a));
  const min = (a, b) => Math.round(a.durationS / 60) - Math.round(b.durationS / 60);
  const more = min(best, fast) > 0 ? `, +${min(best, fast)} min` : ', no mesmo tempo';
  if (count(best, hazardsById, 'alagado') < count(fast, hazardsById, 'alagado')) return `A mais rápida passa por rua com relato de alagamento: escolhi a que desvia${more}.`;
  if (count(best, hazardsById, 'risco') < count(fast, hazardsById, 'risco')) return `Chuva forte em lugar que já alagou na rota mais rápida: escolhi a que desvia${more}.`;
  if (wet === null) return 'Previsão de chuva indisponível: escolhi pelo tempo.';
  if (!wet) return best.places < fast.places || (best !== fast && !min(best, fast)) ? 'Sem chance alta de chuva: entre as mais rápidas, escolhi a com menos registros de alagamento.' : 'Sem chance alta de chuva: escolhi pelo tempo.';
  const cause = x?.fake ? 'Chuva de mentira no caminho' : x?.maxMm >= RULE.wetMm ? `Chuva de até ${x.maxMm.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mm/h no caminho, medida ou prevista` : `Chance de chuva de ${x?.maxProb}%`;
  if (best.places < fast.places) return `${cause}: escolhi a rota ${best.places ? "com " + regs(best.places) : "sem registro de alagamento"} em vez de ${fast.places}${more}.`;
  const fewer = routes.filter((r) => r.places < best.places).sort((a, b) => a.places - b.places || a.durationS - b.durationS)[0];
  if (fewer) return (fewer.gapM || 0) > (best.gapM || 0) + 300 ? `${cause}. A outra rota tem menos registros, mas passa por cidade sem dados de alagamento.`
    : `${cause}, mas a rota com ${regs(fewer.places)} leva ${min(fewer, best)} min a mais, acima do desvio que o app aceita.`;
  return `${cause}: a recomendada ${best.places ? `tem ${regs(best.places)}, e nenhuma outra tem menos` : best.gapM >= 300 ? 'não passa por registro de alagamento conhecido, mas parte do caminho não tem dados' : 'não passa por nenhum registro de alagamento'}.`;
}

const mins = (s) => Math.max(1, Math.round(s / 60));
const list = (names) => (names.length > 3 ? `${names.slice(0, 3).join(', ')} e mais ${names.length - 3}` : names.join(names.length === 2 ? ' e ' : ', '));

/** Por que a rota recomendada é melhor, em frases curtas e só com o que foi comparado. */
export function explain(best, other, hazardsById, mode) {
  const why = [];
  const named = (r) => (r.hazards || []).map((id) => hazardsById.get(id)).filter(Boolean);
  if (other) {
    const gone = named(other).filter((h) => !(best.hazards || []).includes(h.id));
    const names = (status) => [...new Set(gone.filter((h) => h.status === status).map((h) => h.name))];
    const flooded = names('alagado'), risky = names('risco');
    if (flooded.length) why.push({ tone: 'ok', text: `Evita alagamento relatado: ${list(flooded)}.` });
    if (risky.length) why.push({ tone: 'ok', text: `Evita ${risky.length === 1 ? 'um lugar que já alagou e tem' : `${risky.length} lugares que já alagaram e têm`} chuva forte: ${list(risky)}.` });
    const dH = (other.exposure?.heavyS || 0) - (best.exposure?.heavyS || 0);
    const dR = (other.exposure?.rainS || 0) - (best.exposure?.rainS || 0);
    if (dH >= 120) why.push({ tone: 'ok', text: `${mins(dH)} min a menos sob chuva forte, pela previsão.` });
    else if (dR >= 120) why.push({ tone: 'ok', text: `${mins(dR)} min a menos sob chuva, pela previsão.` });
    const dq = (other.quiet || 0) - (best.quiet || 0);
    if (dq > 0) why.push({ tone: 'ok', text: `Passa por ${dq} ${dq === 1 ? 'lugar' : 'lugares'} a menos com registro de alagamento.` });
    const dt = best.durationS - other.durationS;
    if (dt >= 60) why.push({ tone: 'cost', text: `Em troca, leva ${mins(dt)} min a mais.` });
    else if (dt <= -60) why.push({ tone: 'ok', text: `${mins(-dt)} min mais rápida que a outra.` });
  }
  const left = [...new Set(named(best).map((h) => h.name))];
  if (left.length) why.push({ tone: 'risk', text: `Ainda passa por ${list(left)}.` });
  else if (!other && best.exposure?.known === false) why.push({ tone: 'risk', text: 'A previsão não respondeu: não dá para dizer se vai chover no caminho.' });
  else if (!other) why.push({ tone: 'ok', text: `${best.fastest === false ? 'Nenhum' : 'É a mais rápida, e nenhum'} lugar com registro de alagamento no caminho tem chuva forte medida ou prevista para a hora em que você sai.` });
  const x = best.exposure;
  if (x?.known) {
    if (x.heavyS >= 60) why.push({ tone: 'risk', text: `Até ${mins(x.heavyS)} min sob chuva forte no caminho, medida ou prevista.` });
    else if (x.rainS >= 60) why.push({ tone: 'risk', text: `Até ${mins(x.rainS)} min sob chuva no caminho, medida ou prevista.` });
    else why.push({ tone: 'ok', text: 'Sem chuva prevista no trajeto para a hora em que você sai.' });
    if (mode === 'pedestrian' && x.heatS >= 60) why.push({ tone: 'risk', text: `Calor forte a pé: sensação de até ${Math.round(x.maxHeat)}°.` });
  }
  return why;
}

/** Resumo do tempo no caminho, igual para carro, ônibus e a pé. */
export const rainOf = (x) => (x?.known ? { heavyMin: Math.round(x.heavyS / 60), rainMin: Math.round(x.rainS / 60) } : null);

/** Tempo sob chuva saindo agora e nas próximas 3 horas pela mesma rota. "Melhor" = menos chuva forte, depois menos chuva, depois mais cedo. */
export function departures(route, ctx) {
  const rows = [0, 1, 2, 3].map((inHours) => {
    const start = addHours(ctx.start, inHours);
    const x = exposure(route, { ...ctx, start, live: inHours === 0 });
    return { inHours, time: start.slice(11, 16), known: x.known, rainMin: Math.round(x.rainS / 60), heavyMin: Math.round(x.heavyS / 60), heat: x.maxHeat === null ? null : Math.round(x.maxHeat) };
  }).filter((r) => r.known);
  if (rows.length < 2 || rows[0].inHours !== 0) return null;
  return { rows, best: rows.reduce((a, b) => (b.heavyMin < a.heavyMin || (b.heavyMin === a.heavyMin && b.rainMin < a.rainMin) ? b : a)).inHours };
}
