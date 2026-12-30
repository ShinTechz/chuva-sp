import { createHash } from 'node:crypto';
import { conditions, loadGrid, loadStateGauges, loadStateGrid, midwayHazards, missing, orDirect, tripPoints } from './conditions.js';
import { config } from './config.js';
import { nowLocalIn, periodWindow, reportHazards } from './lib/risk.js';
import { addHours, departures, exposure, worstExposure } from './lib/zones.js';
import { cityAt, getRegion, pointsIn, state } from './regions/index.js';
import { gaugesFor } from './sources/cemaden.js';
import { gridUrl, parseGrid } from './sources/rainGrid.js';
import { describe, labelRoutes, nameHighways, planRoute, planTransit, tradeOff } from './sources/routing.js';
import { hasTraffic } from './sources/traffic.js';
import { backupGrid } from './sources/metNorway.js';
import { cache, reports as reportStore } from './store.js';

/** Chuva forte no caminho todo, só para o teste do despertador. */
const fakeRain = (x) => ({ rainS: x.durationS, heavyS: x.durationS, heatS: 0, maxMm: 10, maxProb: 100, maxHeat: null, known: true, fake: true });

/**
 * Compara as rotas entre dois pontos do estado, com a chuva e os alagamentos do caminho. Devolve `{ failed }` se o serviço de rotas não responder e `{ none }` se não há linha de transporte público.
 * `inMin`: sai daqui a tantos minutos (só com o período "agora"). `fake`: finge chuva forte no caminho.
 * `by`: chegar até este instante (ms). Muda o transporte público, que tem horário, e o trânsito.
 * `traffic`: conta o trânsito da hora, se houver chave.
 * `ask`: sem previsão, devolve `{ direct }` para o aparelho buscar, sem calcular a rota. `found`: o que ele buscou.
 * `wait`: a saída pode ser até tantas horas depois; vale a pior chuva dessa janela.
 */
export async function planTrip({ from, to, mode, period, inMin = 0, by = 0, fake = false, wait = 0, ask = false, found = null, traffic = false }) {
  const nowLocal = nowLocalIn(state.timezone);
  const live = period === 'agora';
  const cityIds = [...new Set([cityAt(from), cityAt(to)])];
  const points = tripPoints(from, to);
  const cachedGrid = await loadStateGrid();
  if (ask && !fake && missing(cachedGrid)) return { direct: { grid: gridUrl(state, points, 2) } };
  const direct = orDirect(cachedGrid, found?.grid, (raw) => parseGrid(points, raw));
  const stateGrid = (!fake && missing(direct) && await backupGrid(points)) || direct;
  const own = stateGrid !== cachedGrid; // a malha veio do aparelho ou da reserva: a da cidade que envelheceu sai da conta
  const [conds, raw, ...grids] = await Promise.all([
    Promise.all(cityIds.map((id) => conditions(getRegion(id), period, undefined, undefined, stateGrid))),
    loadStateGauges(),
    ...cityIds.map((id) => loadGrid(getRegion(id))),
  ]);
  const grid = [...grids.flatMap((g) => (own && g.stale ? [] : g.data || [])), ...(stateGrid.data || [])];
  const stations = raw.data ? gaugesFor(raw.data, state).stations.filter((s) => s.online && s.coords) : [];
  // cidades no meio do caminho: pontos no retângulo entre as pontas, com folga
  const pad = 0.05 + Math.max(Math.abs(from[0] - to[0]), Math.abs(from[1] - to[1])) * 0.25;
  const box = [Math.min(from[0], to[0]) - pad, Math.min(from[1], to[1]) - pad, Math.max(from[0], to[0]) + pad, Math.max(from[1], to[1]) + pad];
  const reports = reportStore.list();
  const local = [...conds.flatMap((c) => c.hazards.filter((h) => h.kind !== 'relato')), ...midwayHazards(pointsIn(box, cityIds), grid, stations, reports, period, nowLocal)];
  const hazards = [...local, ...reportHazards(reports, local)].filter((h) => h.status !== 'normal');
  const starts = live ? [nowLocal] : periodWindow(grid[0]?.hours || [], period, nowLocal).hours.map((h) => h.time);
  const start = addHours(starts[0] || nowLocal, inMin / 60);
  const ctx = { grid, gauges: stations, start, live: live && inMin < 60 }; // a chuva medida só vale para a próxima hora
  const key = `route:${from}:${to}:${mode}:${start.slice(0, mode === 'transit' ? 15 : 13)}:${wait}:${by}:${period}:${fake}:${own ? createHash('sha1').update(JSON.stringify(stateGrid.data)).digest('hex') : ''}:${hazards.map((h) => h.id + h.status).join('|')}`;
  const jam = traffic && mode === 'auto' && hasTraffic();
  const compute = async () => {
    const weigh = (x) => (fake ? fakeRain(x) : live && !wait ? exposure(x, ctx) : worstExposure(x, ctx, live ? Array.from({ length: wait + 1 }, (_, i) => addHours(start, i)) : starts));
    const finish = ({ primary, alternative, routes, ...plan }) => { // eslint-disable-line no-unused-vars
      const list = labelRoutes(routes.map(({ r: x, via }) => ({ via, ...describe(x, local) })));
      const quiet = new Set(list.flatMap((x) => x.known));
      return { ...plan, why: [...plan.why, ...tradeOff(list)], routes: list, quiet: local.filter((h) => h.status === 'normal' && quiet.has(h.id)) };
    };
    const plan = mode === 'transit' ? await planTransit({ from, to, start, by, hazards, weigh, points: local }) : await planRoute({ from, to, mode, hazards, weigh, compare: true, points: local, when: jam ? { start, by } : null });
    if (!plan) return { none: true };
    if (mode !== 'transit') await nameHighways(plan.routes);
    const best = plan.outcome === 'desvio' ? plan.alternative : plan.primary;
    return { ...finish(plan), departures: live && mode !== 'transit' ? departures(best, ctx) : null };
  };
  // a TomTom não deixa guardar as respostas
  const r = jam ? await compute().then((data) => ({ data, fetchedAt: Date.now() }), (e) => ({ data: null, error: e.message })) : await cache.get(key, config.ttl.route, compute);
  if (!r.data) return { failed: r.error };
  if (r.data.none) return r.data;
  const { quiet, ...data } = r.data;
  return { ...data, backup: !!stateGrid.backup, hazards: [...hazards, ...quiet], period, computedAt: new Date(r.fetchedAt).toISOString() };
}
