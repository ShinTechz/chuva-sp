// Banco do app: um arquivo SQLite (node:sqlite, já vem no Node). Guarda relatos, o que foi previsto e o que choveu.
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const HOUR = 3600_000;
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY, region TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, rain TEXT NOT NULL, water TEXT NOT NULL,
    created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, still INTEGER NOT NULL, gone INTEGER NOT NULL,
    device TEXT, voters TEXT NOT NULL, removed INTEGER NOT NULL DEFAULT 0);
  -- chuva medida: uma linha por estação e horário de leitura
  CREATE TABLE IF NOT EXISTS readings (station_id TEXT NOT NULL, region TEXT NOT NULL, at INTEGER NOT NULL, mm_1h REAL NOT NULL, PRIMARY KEY (station_id, at));
  CREATE INDEX IF NOT EXISTS readings_region_at ON readings (region, at);
  -- previsão: \`hour\` é o fim da hora prevista; vale a última versão salva antes de a hora começar
  CREATE TABLE IF NOT EXISTS forecasts (region TEXT NOT NULL, hour INTEGER NOT NULL, mm REAL NOT NULL, prob INTEGER, saved_at INTEGER NOT NULL, PRIMARY KEY (region, hour));
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

export function openDb(file = ':memory:') {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  const q = {
    putReport: db.prepare('INSERT OR REPLACE INTO reports VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)'),
    forget: db.prepare("UPDATE reports SET device = NULL, voters = '{}' WHERE device IS NOT NULL AND (removed = 1 OR expires_at <= ?)"),
    openReports: db.prepare('SELECT * FROM reports WHERE removed = 0 AND expires_at > ?'),
    putReading: db.prepare('INSERT OR IGNORE INTO readings VALUES (?,?,?,?)'),
    putForecast: db.prepare('INSERT OR REPLACE INTO forecasts VALUES (?,?,?,?,?)'),
    history: db.prepare(`
      SELECT f.hour, f.mm, f.prob, MAX(r.mm_1h) AS measured, COUNT(DISTINCT r.station_id) AS stations,
             COUNT(DISTINCT CASE WHEN r.mm_1h >= 0.2 THEN r.station_id END) AS rained
      FROM forecasts f JOIN readings r ON r.region = f.region AND r.at > f.hour - 600000 AND r.at <= f.hour
      WHERE f.region = ? AND f.hour <= ?
      GROUP BY f.hour ORDER BY f.hour DESC LIMIT 24`),
    totals: db.prepare('SELECT (SELECT COUNT(*) FROM forecasts) AS forecasts, (SELECT COUNT(*) FROM readings) AS readings, (SELECT COUNT(*) FROM reports) AS reports'),
  };
  // chave sorteada uma vez e guardada: os votos salvos continuam valendo depois de reiniciar
  db.prepare("INSERT OR IGNORE INTO meta VALUES ('secret', ?)").run(randomBytes(32).toString('hex'));
  const { value: secret } = db.prepare("SELECT value FROM meta WHERE key = 'secret'").get();
  return {
    secret: () => secret,
    saveReport(r, removed = false) {
      q.putReport.run(r.id, r.region, r.lat, r.lon, r.rain, r.water, r.createdAt, r.expiresAt, r.still, r.gone, r.device, JSON.stringify(r.voters || {}), removed ? 1 : 0);
    },
    /** Relato encerrado fica no histórico, mas sem nada que ligue a quem enviou ou votou. */
    forget: (now) => q.forget.run(now).changes,
    openReports: (now) => q.openReports.all(now).map((r) => ({ id: r.id, region: r.region, lat: r.lat, lon: r.lon, rain: r.rain, water: r.water, createdAt: r.created_at, expiresAt: r.expires_at, still: r.still, gone: r.gone, device: r.device, voters: JSON.parse(r.voters) })),
    saveReadings(region, stations) {
      for (const s of stations) {
        const at = Date.parse(s.lastReadingAt);
        if (Number.isFinite(at) && s.acc?.h1 != null) q.putReading.run(String(s.id), region, at, s.acc.h1);
      }
    },
    /** zones = { id: { hours } } com hora local de São Paulo (UTC-3, sem horário de verão). Guarda as próximas 6 horas que ainda não começaram. */
    saveForecast(region, zones, now = Date.now()) {
      const worst = new Map();
      for (const z of Object.values(zones || {})) for (const h of z.hours) {
        const hour = Date.parse(`${h.time}:00-03:00`);
        if (!(hour - HOUR > now && hour - HOUR <= now + 6 * HOUR) || h.precipitation == null) continue;
        const w = worst.get(hour) || { mm: 0, prob: null };
        worst.set(hour, { mm: Math.max(w.mm, h.precipitation), prob: h.probability == null ? w.prob : Math.max(w.prob ?? 0, h.probability) });
      }
      for (const [hour, w] of worst) q.putForecast.run(region, hour, w.mm, w.prob, now);
    },
    history: (region, now = Date.now()) => q.history.all(region, now).map((r) => ({ ...r })),
    totals: () => ({ ...q.totals.get() }),
  };
}
