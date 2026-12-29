import { createReadStream, createWriteStream, existsSync, renameSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pipeline } from 'node:stream/promises';
import { createBrotliDecompress } from 'node:zlib';
import { haversine } from '../lib/geo.js';
import { getRegion } from '../regions/index.js';

// Empresas da Overture Maps (npm run bake:places): o OpenStreetMap conhece as ruas, mas falta muita empresa. Fica no servidor, sem consulta de rede.
// A base não diz quando a empresa foi vista: a tela mostra o endereço e pede para conferir no mapa.
export const SCHEMA = `
  CREATE TABLE places (id INTEGER PRIMARY KEY, name TEXT NOT NULL, addr TEXT NOT NULL, city TEXT NOT NULL, lon INTEGER NOT NULL, lat INTEGER NOT NULL);
  CREATE TABLE info (release TEXT NOT NULL);
  CREATE VIRTUAL TABLE names USING fts5(name, area, content='', detail=column);`;
/** Palavras sem acento nem pontuação. "McDonald's" vira "mcdonalds", como as pessoas digitam. */
export const words = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ'’`]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

const PACKED = new URL('../regions/sp/empresas.db.br', import.meta.url);
let db = null;
/** Abre a base; a primeira vez descompacta para a pasta temporária. Sem o arquivo, a busca segue só com o mapa aberto. */
export async function openCompanies() {
  try {
    const file = join(tmpdir(), `chuva-empresas-${Math.round(statSync(PACKED).mtimeMs)}-${statSync(PACKED).size}.db`);
    if (!existsSync(file)) {
      const part = `${file}.${process.pid}`;
      try { await pipeline(createReadStream(PACKED), createBrotliDecompress(), createWriteStream(part)); renameSync(part, file); } finally { rmSync(part, { force: true }); }
    }
    db = new DatabaseSync(file, { readOnly: true });
  } catch (e) { console.warn('Sem a base de empresas:', e.message); }
}
/** Para os testes: usa outra base já aberta. */
export const useCompanies = (other) => { db = other; };

/** Empresas com todas as palavras de `q` no nome, no endereço ou na cidade, e a primeira no nome. As mais perto de `at` primeiro; a que só cita a palavra no meio do nome vale 10 km a mais. */
export function companies(q, at, limit = 12) {
  const all = words(q).filter((w) => w.length > 1).slice(0, 8);
  if (!db || !all.length) return [];
  const match = `${all.map((w) => `"${w}"*`).join(' AND ')} AND name : "${all[0]}"*`;
  // shortcut: "bar" sozinho casa com dezenas de milhares e só os 20 mil primeiros são comparados; indexar por região se isso atrapalhar
  return db.prepare('SELECT p.* FROM (SELECT rowid FROM names WHERE names MATCH ? LIMIT 20000) JOIN places p ON p.id = rowid').all(match)
    .map((p) => ({ ...p, coords: [p.lon / 1e5, p.lat / 1e5] }))
    .map((p) => ({ ...p, m: haversine(at, p.coords) + (words(p.name)[0].startsWith(all[0]) ? 0 : 10_000) })).sort((a, b) => a.m - b.m).slice(0, limit)
    .map((p) => ({ id: `emp-${p.id}`, title: p.name, subtitle: `${p.addr} · ${getRegion(p.city).name}`, kind: 'Empresa', icon: 'shop', note: null, exact: true, coords: p.coords }));
}
/** Mês da base, "12/2026", ou undefined sem ela. */
export const release = () => db?.prepare('SELECT release FROM info').get().release.replace(/^(\d{4})-(\d\d).*/, '$2/$1');
