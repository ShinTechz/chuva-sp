import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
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

/** Repositório de relatos em memória, com expiração e persistência simples em JSON */
export function createReportStore({ file, ttlMs, now = () => Date.now() }) {
  let items = [];
  if (file && existsSync(file)) {
    try { items = JSON.parse(readFileSync(file, 'utf8')).filter((r) => r.expiresAt > now()); } catch { items = []; }
  }
  let saveTimer = null;
  const save = () => {
    if (!file) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify(items));
    }, 300);
  };
  return {
    add(clean, regionId) {
      const createdAt = now();
      const r = { id: randomUUID(), region: regionId, ...clean, createdAt, expiresAt: createdAt + ttlMs };
      items.push(r);
      save();
      return r;
    },
    list(regionId) { return items.filter((r) => r.region === regionId && r.expiresAt > now()); },
    /** remove expirados; devolve os ids removidos */
    sweep() {
      const t = now();
      const gone = items.filter((r) => r.expiresAt <= t).map((r) => r.id);
      if (gone.length) { items = items.filter((r) => r.expiresAt > t); save(); }
      return gone;
    },
  };
}
