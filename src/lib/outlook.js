// A resposta curta das próximas 24 h: o que atrapalha, até quando, e o melhor horário para sair.
// Entrada: horas do servidor { time, mm, prob, heat }. Chuva pelas classes da OMM: moderada 2,5 mm/h, forte 10 mm/h.
const HEAVY = 10;
const HOT = 32, EXTREME = 41;
const hourNum = (t) => Number(t.slice(11, 13));

/** Trechos seguidos de horas em que `test` vale; um buraco de 1 h não separa o trecho. */
export function runs(hours, test, gap = 1) {
  const out = [];
  hours.forEach((h, i) => {
    if (!test(h)) return;
    const last = out.at(-1);
    if (last && i - last.to <= gap + 1) last.to = i; else out.push({ from: i, to: i });
  });
  return out;
}

const dayTag = (hours, i) => (hours[i].time.slice(0, 10) === hours[0].time.slice(0, 10) ? '' : 'amanhã ');
/** "até 18h", "das 14h às 18h", "amanhã das 14h às 18h" ou "nas próximas 24 h" */
export function span(hours, { from, to }) {
  if (from === 0 && to === hours.length - 1) return 'nas próximas 24 h';
  const end = `${(hourNum(hours[to].time) + 1) % 24}h`;
  if (from === 0) return `até ${dayTag(hours, to)}${end}`;
  return `${dayTag(hours, from)}das ${hourNum(hours[from].time)}h às ${end}`;
}
function heatBlock(hours) {
  const hot = runs(hours, (h) => h.heat >= HOT)[0];
  if (!hot) return null;
  const worst = runs(hours.slice(hot.from, hot.to + 1), (h) => h.heat >= EXTREME)[0];
  const r = worst ? { from: worst.from + hot.from, to: worst.to + hot.from } : hot;
  return { kind: 'heat', level: worst ? 3 : 2, from: r.from, title: `Calor ${worst ? 'extremo' : 'forte'} ${span(hours, r)}` };
}

function rainBlock(hours) {
  const strong = runs(hours, (h) => h.mm >= HEAVY)[0];
  const wet = strong || runs(hours, (h) => h.mm >= 0.2)[0];
  // sem milímetros previstos, uma chance alta ainda vale dizer, com o número dela
  const r = wet || runs(hours, (h) => h.prob >= 60)[0];
  if (!r) return null;
  const slice = hours.slice(r.from, r.to + 1);
  const mm = Math.max(...slice.map((h) => h.mm ?? 0));
  const name = strong ? 'Chuva forte prevista' : mm >= 2.5 ? 'Chuva moderada prevista' : mm >= 1 ? 'Chuva fraca prevista' : wet ? 'Garoa prevista' : `${Math.max(...slice.map((h) => h.prob))}% de chance de chuva`;
  return { kind: 'rain', level: strong ? 2 : 1, from: r.from, title: `${name} ${span(hours, r)}` };
}

function advice(main, rain) {
  if (main.kind === 'heat') return `${main.level === 3 ? 'Evite sair nesse horário. Se precisar, leve' : 'Se for sair, evite o sol e leve'} água${rain ? ' e guarda-chuva' : ''}.`;
  return main.level === 2 ? 'Se puder, espere passar.' : 'Leve guarda-chuva.';
}

export function outlook(hours) {
  if (!hours?.length) return null;
  const heat = heatBlock(hours), rain = rainBlock(hours);
  // primeiro o mais grave; no empate, o que chega antes
  const [main] = [heat, rain].filter(Boolean).sort((a, b) => b.level - a.level || a.from - b.from);
  return {
    tone: !main ? 'ok' : main.kind === 'heat' ? 'heat' : main.level >= 2 ? 'risk' : 'rain',
    icon: !main ? 'check' : main.kind === 'heat' ? 'sun' : main.level >= 2 ? 'risk' : 'rain',
    title: main ? main.title : 'Sem chuva nem calor forte',
    action: main ? advice(main, rain) : 'Nada na previsão atrapalha nas próximas 24 h.',
  };
}

/** O que o pluviômetro mais perto mediu. Ele só registra de 0,2 mm em 0,2 mm: garoa fina pode não aparecer. */
export function measuredNow(stations, coords, maxKm = 8) {
  const km = (s) => Math.hypot((s.coords[0] - coords[0]) * Math.cos((coords[1] * Math.PI) / 180), s.coords[1] - coords[1]) * 111.3;
  const s = (stations || []).filter((x) => x.online && x.coords && km(x) <= maxKm).sort((a, b) => km(a) - km(b))[0];
  if (!s) return null;
  const n = (v) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mm`;
  const { h1, h24 } = s.acc;
  return { text: h1 > 0 ? `Choveu ${n(h1)} na última hora` : h24 > 0 ? `Sem chuva medida na última hora, ${n(h24)} em 24 h` : 'Sem chuva medida na última hora', name: s.name, at: s.lastReadingAt };
}


const day = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
/** Avisos do INMET juntos por assunto, o mais grave primeiro: "Tempestade: 26/12 e 27/12". */
export function groupAlerts(alerts, nowLocal) {
  const rank = (a) => ['Perigo Potencial', 'Perigo', 'Grande Perigo'].indexOf(a.severity);
  const now = nowLocal.replace('T', ' ');
  const groups = new Map();
  for (const a of [...(alerts || [])].sort((x, y) => rank(y) - rank(x))) {
    const g = groups.get(a.title) || { title: a.title, severity: a.severity, color: a.color, items: [] };
    g.items.push(a); groups.set(a.title, g);
  }
  return [...groups.values()].map((g) => {
    const items = g.items.sort((a, b) => a.start.localeCompare(b.start));
    const when = items.map((a) => (a.start <= now ? `até ${day(a.end)}` : day(a.start) === day(a.end) ? day(a.start) : `${day(a.start)} a ${day(a.end)}`));
    return { ...g, items, when: [...new Set(when)].join(' e ') };
  });
}
