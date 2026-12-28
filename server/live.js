import { WebSocketServer } from 'ws';
import { loadRivers, loadSources, loadStateGauges } from './conditions.js';
import { config } from './config.js';
import { HEAVY } from './lib/zones.js';
import { keepNewsFresh } from './news.js';
import { defaultRegion, getRegion } from './regions/index.js';
import { db, reports } from './store.js';

// Tudo que acontece sem ninguém pedir: canal ao vivo, leitura das fontes de tempos em tempos e histórico no banco.
export const clients = new Set();
/** Cidades com alguém olhando agora: só elas são atualizadas em segundo plano. */
const watched = () => [...new Set([...clients].map((ws) => ws.region))];
export function broadcast(regionId, msg) {
  const data = JSON.stringify(msg);
  for (const ws of clients) if (ws.region === regionId && ws.readyState === 1) ws.send(data);
}

let snap = null; // id -> estação de chuva da última leitura
let rivers = [];
const liveMessage = (stations, full = false) => JSON.stringify({ type: 'live', full, stations: stations.map(({ positionPrecision, ...s }) => ({ ...s, approx: positionPrecision === 'aproximada' })), rivers }); // eslint-disable-line no-unused-vars
const sendAll = (data) => { for (const ws of clients) if (ws.readyState === 1) ws.send(data); };
const mark = (s) => `${s.lastReadingAt}|${s.acc.h1}|${s.acc.h24}|${s.online}`;

/** Consulta as fontes e manda só as estações que mudaram. Roda apenas com alguém olhando. */
async function pollLive() {
  if (!clients.size || config.offline) return;
  const [{ data }, levels] = await Promise.all([loadStateGauges(), loadRivers()]);
  if (!data) return;
  const next = new Map(data.filter((s) => s.coords).map((s) => [s.id, s]));
  // estação que saiu da resposta parou de transmitir: vai como desligada
  for (const [id, s] of snap || []) if (!next.has(id)) next.set(id, { ...s, online: false });
  const changed = [...next.values()].filter((s) => { const old = snap?.get(s.id); return !old || mark(old) !== mark(s); });
  const riversChanged = JSON.stringify(levels) !== JSON.stringify(rivers);
  const heavy = (s) => s?.online && s.acc.h1 >= HEAVY;
  const alarm = changed.some((s) => heavy(s) !== heavy(snap?.get(s.id)));
  const first = !snap;
  snap = next; rivers = levels;
  if (changed.length || riversChanged) sendAll(liveMessage(changed, first));
  // chuva forte começou ou parou em algum lugar: a situação das ruas também muda
  if (alarm && !first) for (const id of watched()) broadcast(id, { type: 'conditions:changed', at: new Date().toISOString() });
}

/** Grava no banco a previsão e a chuva medida da cidade padrão e das que alguém está olhando. */
async function record() {
  const plain = (s) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  for (const region of [...new Set([defaultRegion, ...watched()])].map(getRegion)) {
    const { forecast, gauges } = await loadSources(region);
    db.saveForecast(region.id, forecast.data?.zones);
    db.saveReadings(region.id, (gauges.data?.stations || []).filter((s) => plain(s.city || '') === plain(region.name)));
  }
}
const keepRecord = () => record().catch((e) => console.warn('[chuva] histórico:', e.message));

/** Abre o WebSocket no servidor HTTP e liga os relógios. */
export function startLive(server) {
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 });
  wss.on('connection', (ws, req) => {
    const url = new URL(req.url, 'http://localhost');
    ws.region = getRegion(url.searchParams.get('region'))?.id || defaultRegion;
    ws.isAlive = true;
    clients.add(ws);
    ws.send(JSON.stringify({ type: 'hello', reports: reports.list(ws.region), serverTime: new Date().toISOString() }));
    // quem chega recebe todas as medições; depois, só o que mudar
    if (snap) ws.send(liveMessage([...snap.values()], true));
    pollLive().catch((e) => console.warn('[chuva] ao vivo:', e.message));
    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('message', () => {}); // canal só de saída; relatos entram via POST validado
    ws.on('close', () => clients.delete(ws));
    // aba fechada ou recarregada no meio de um envio: só registra, não derruba nada
    ws.on('error', () => { clients.delete(ws); });
  });

  // quem caiu sai da lista; relato vencido sai do mapa
  setInterval(() => {
    for (const ws of clients) {
      if (!ws.isAlive) { ws.terminate(); clients.delete(ws); continue; }
      ws.isAlive = false;
      ws.ping();
    }
    const gone = reports.sweep();
    if (gone.length) for (const id of watched()) broadcast(id, { type: 'report:expired', ids: gone });
  }, 30_000).unref();

  setInterval(() => { pollLive().catch((e) => console.warn('[chuva] ao vivo:', e.message)); }, config.liveEveryMs).unref();

  setInterval(async () => {
    for (const region of watched().map(getRegion)) {
      await loadSources(region).catch(() => {});
      broadcast(region.id, { type: 'conditions:changed', at: new Date().toISOString() });
    }
  }, config.refreshEveryMs).unref();
  if (config.offline) return;
  setInterval(keepRecord, config.recordEveryMs).unref();
  keepRecord();
  keepNewsFresh(() => { for (const id of watched()) broadcast(id, { type: 'conditions:changed', at: new Date().toISOString() }); });
}
