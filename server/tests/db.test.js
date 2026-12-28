import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../db.js';
import { createReportStore } from '../reports.js';

test('relato sobrevive ao reinício; o retirado não volta, mas fica no histórico', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'chuva-db-')), 'a.db');
  const open = () => { const db = openDb(file); return { db, s: createReportStore({ db, ttlMs: 60_000 }) }; };
  const a = open();
  const kept = a.s.add({ lat: -23.9, lon: -46.3, rain: 'forte', water: 'alagado' }, 'santos', 'eu');
  const gone = a.s.add({ lat: -23.9, lon: -46.3, rain: 'nao', water: 'seco' }, 'santos', 'eu');
  a.s.vote(gone.id, 'eu', false);
  const b = open();
  assert.deepEqual(b.s.list('santos').map((r) => r.id), [kept.id]);
  assert.equal(b.db.totals().reports, 2);
});

test('previsto x choveu: cruza a previsão feita antes com a leitura do fim da hora', () => {
  const db = openDb();
  const now = Date.parse('2026-12-28T15:30:00-03:00');
  const hour = (time, precipitation, probability) => ({ time, precipitation, probability });
  // a hora das 16h (15h às 16h) já começou: não pode ser gravada como previsão
  db.saveForecast('santos', { orla: { hours: [hour('2026-12-28T16:00', 9, 90), hour('2026-12-28T17:00', 0.5, 40)] }, morro: { hours: [hour('2026-12-28T17:00', 1.5, 20)] } }, now);
  const station = (id, time, h1) => ({ id, lastReadingAt: `2026-12-28T${time}:00-03:00`, acc: { h1 } });
  db.saveReadings('santos', [station('a', '17:00', 2.4), station('b', '16:50', 0), station('b', '17:00', 0), station('c', '16:00', 30)]);
  const rows = db.history('santos', now + 3 * 3600_000);
  assert.deepEqual(rows, [{ hour: Date.parse('2026-12-28T17:00:00-03:00'), mm: 1.5, prob: 40, measured: 2.4, stations: 2, rained: 1 }]);
});

test('relato encerrado esquece quem enviou e quem votou', () => {
  const db = openDb();
  let t = 0;
  const s = createReportStore({ db, ttlMs: 100, now: () => t });
  s.add({ lat: 0, lon: 0, rain: 'forte', water: 'alagado' }, 'santos', 'eu');
  s.sweep(); assert.equal(db.openReports(0)[0].device, 'eu');
  t = 200; s.sweep();
  assert.deepEqual([db.openReports(0)[0].device, db.openReports(0)[0].voters], [null, {}]);
});
