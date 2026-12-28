import { randomUUID } from 'node:crypto';
import { inBbox } from './lib/geo.js';

export const RAIN = ['nao', 'fraca', 'forte'];
export const WATER = ['seco', 'pocas', 'alagado', 'intransitavel'];

export class ValidationError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

/** Valida o corpo de um relato. Retorna o objeto limpo ou lança ValidationError. */
export function validateReport(body, region) {
  if (!body || typeof body !== 'object') throw new ValidationError('Corpo do relato ausente.');
  const lat = Number(body.lat), lon = Number(body.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new ValidationError('Localização inválida.');
  if (!inBbox([lon, lat], region.bbox)) throw new ValidationError(`O ponto está fora da área coberta (${region.name}).`);
  if (!RAIN.includes(body.rain)) throw new ValidationError('Informe se está chovendo.');
  if (!WATER.includes(body.water)) throw new ValidationError('Informe o nível da água.');
  return { lat: +lat.toFixed(5), lon: +lon.toFixed(5), rain: body.rain, water: body.water };
}

/** Limite por chave em janela deslizante + intervalo mínimo entre envios */
export function createRateLimiter({ max, windowMs, minIntervalMs = 0 }, now = () => Date.now()) {
  const hits = new Map();
  return {
    check(key) {
      const t = now();
      const list = (hits.get(key) || []).filter((x) => t - x < windowMs);
      hits.set(key, list);
      if (list.length && t - list.at(-1) < minIntervalMs) {
        return { ok: false, retryAfterS: Math.ceil((minIntervalMs - (t - list.at(-1))) / 1000) };
      }
      if (list.length >= max) return { ok: false, retryAfterS: Math.ceil((windowMs - (t - list[0])) / 1000) };
      return { ok: true };
    },
    hit(key) {
      const list = hits.get(key) || [];
      list.push(now());
      hits.set(key, list);
    },
  };
}

/** sem quem criou nem quem votou */
const pub = (r) => { const p = { ...r }; delete p.device; delete p.voters; return p; };

/** Relatos em memória, com expiração. Com `db`, cada mudança vai para o banco e os abertos voltam depois de reiniciar. */
export function createReportStore({ db = null, ttlMs, now = () => Date.now() }) {
  let items = db ? db.openReports(now()) : [];
  return {
    add(clean, regionId, device = null) {
      const createdAt = now();
      const r = { id: randomUUID(), region: regionId, ...clean, createdAt, expiresAt: createdAt + ttlMs, still: 0, gone: 0, device, voters: {} };
      items.push(r);
      db?.saveReport(r);
      return pub(r);
    },
    /** relatos válidos da cidade, ou do estado todo sem cidade */
    list(regionId) { return items.filter((r) => (!regionId || r.region === regionId) && r.expiresAt > now()).map(pub); },
    /**
     * "Ainda está assim" renova o prazo, uma vez por `voter`. "Já passou" tira do mapa se vier de quem criou ou com 2 votos de vantagem.
     * Um voto por `voter` (a rede, na API), vale o último. Devolve { report, removed }, ou null se o relato não existe mais.
     */
    vote(id, device, still, voter = device) {
      const r = items.find((x) => x.id === id && x.expiresAt > now());
      if (!r) return null;
      r.voters ||= {};
      const own = r.device === device;
      if (still && !own && r.voters[voter] === undefined) r.expiresAt = now() + ttlMs;
      r.voters[voter] = still;
      const all = Object.values(r.voters);
      r.still = all.filter(Boolean).length;
      r.gone = all.length - r.still;
      const removed = !still && (own || r.gone - r.still >= 2);
      if (removed) items = items.filter((x) => x !== r);
      db?.saveReport(r, removed);
      return { report: pub(r), removed };
    },
    /** remove expirados; devolve os ids removidos */
    sweep() {
      const t = now();
      const gone = items.filter((r) => r.expiresAt <= t).map((r) => r.id);
      if (gone.length) items = items.filter((r) => r.expiresAt > t);
      db?.forget(t);
      return gone;
    },
  };
}
