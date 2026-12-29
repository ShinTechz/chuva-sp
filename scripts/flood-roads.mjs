const NAMES = { SP021: 'Rodoanel', SP065: 'Rod. Dom Pedro I', SP070: 'Rod. Ayrton Senna', SP099: 'Rod. dos Tamoios', SP150: 'Via Anchieta', SP160: 'Rod. dos Imigrantes', SP270: 'Rod. Raposo Tavares', SP280: 'Rod. Castello Branco', SP300: 'Rod. Marechal Rondon', SP310: 'Rod. Washington Luís', SP330: 'Via Anhanguera', SP348: 'Rod. dos Bandeirantes' };
const NEAR_M = 300, MIN_DAYS = 2;

/** Junta os registros da mesma rodovia a até 300 m e fica com o que alagou em dois dias ou mais: poça única não vira lugar que alaga. */
export function groupFloods(rows, distance) {
  const groups = [];
  for (const r of rows) {
    const coords = [Number(r.LONGITUDE), Number(r.LATITUDE)], day = r.DATA_INICIO?.slice(0, 10);
    if (!r.RODOVIA || !coords[0] || !coords[1] || !day) continue;
    const g = groups.find((x) => x.road === r.RODOVIA && distance(x.coords, coords) <= NEAR_M);
    if (g) g.days.add(day); else groups.push({ road: r.RODOVIA, km: Number(r.KM), coords, days: new Set([day]) });
  }
  const used = new Set();
  return groups.filter((g) => g.days.size >= MIN_DAYS).map((g) => {
    const days = [...g.days].sort(), code = g.road.replace(/^SP[A-Z]?(?=\d)/, (x) => `${x}-`), [first, last] = [days[0], days.at(-1)].map((d) => Number(d.slice(0, 4)));
    let id = `art-${g.road.toLowerCase().replace(/\W+/g, '-')}-${g.km}`;
    while (used.has(id)) id += 'x';
    used.add(id);
    return {
      id, name: `${NAMES[g.road] ? `${NAMES[g.road]} (${code})` : `Rodovia ${code}`}, km ${Math.floor(g.km)}`,
      detail: `Alagou em ${days.length} dias ${first === last ? `em ${first}` : `entre ${first} e ${last}`}`, coords: g.coords.map((n) => +n.toFixed(5)), radiusM: 80,
      evidence: [{ source: 'ARTESP', url: 'https://dadosabertos.artesp.sp.gov.br/dataset/ocorrencias', year: last }],
    };
  });
}
