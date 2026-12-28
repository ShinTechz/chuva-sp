import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildHazards, periodWindow, rainClass, liveStatus } from '../lib/risk.js';

const hours = (date, vals) => vals.map((v, i) => ({ time: `${date}T${String(i).padStart(2, '0')}:00`, precipitation: v, probability: 80 }));
const day = (d) => hours(d, Array(24).fill(0));

test('classificação de chuva', () => {
  assert.equal(rainClass(0), 'seco');
  assert.equal(rainClass(1), 'fraca');
  assert.equal(rainClass(6), 'moderada');
  assert.equal(rainClass(20), 'forte');
  assert.equal(rainClass(null), 'sem-dado');
});

test('período: hoje começa depois do "Agora" e nunca vira amanhã sozinho', () => {
  const h = [...day('2026-12-31'), ...day('2027-01-01')];
  const w = (id, t) => { const x = periodWindow(h, id, `2026-12-31T${t}`); return [x.day, x.date, x.hours[0]?.time.slice(11, 13), x.hours.length]; };
  assert.deepEqual(w('tarde', '10:00'), ['hoje', '2026-12-31', '13', 5]);
  assert.deepEqual(w('noite', '14:00'), ['hoje', '2026-12-31', '18', 6]);
  assert.deepEqual(w('manha', '13:00'), ['hoje', '2026-12-31', undefined, 0]); // já passou
  assert.deepEqual(w('amanha-manha', '13:00'), ['amanhã', '2027-01-01', '06', 6]);
});

test('ponto em alerta só com 10 mm/h (forte na OMM), previsto ou medido', () => {
  const run = (mm, h1 = 0) => buildHazards({
    region: { floodPoints: [{ id: 'a', name: 'Rua A', coords: [-46.33, -23.96], radiusM: 150, zone: 'z' }] },
    forecast: { zones: { z: { hours: hours('2026-12-16', Array(24).fill(mm)) } } },
    gauges: { stations: [{ online: true, coords: [-46.331, -23.961], name: 'X', lastReadingAt: 'x', acc: { h1 } }] },
    reports: [], periodId: 'agora', nowLocal: '2026-12-16T10:00',
  })[0];
  assert.equal(run(9.9).status, 'normal'); // chance alta ou chuva moderada não vira alerta
  assert.equal(run(10).status, 'risco');
  assert.deepEqual([run(0, 12).status, run(0, 12).risk.measured.h1], ['risco', 12]);
});

test('pluviômetro com chuva muito forte não marca alagado, só aumenta o risco', () => {
  const point = { coords: [-46.33, -23.96], radiusM: 200 };
  const st = [{ online: true, coords: [-46.331, -23.961], name: 'X', acc: { h1: 25 } }];
  const s = liveStatus(point, [], st, 1);
  assert.equal(s.flooded, false);
  assert.equal(s.heavy.h1, 25);
});

test('relato de alagamento perto marca o ponto como alagado', () => {
  const point = { coords: [-46.33, -23.96], radiusM: 200 };
  const now = 1_000_000;
  const near = { lat: -23.9601, lon: -46.3301, water: 'alagado', expiresAt: now + 1 };
  const far = { lat: -23.99, lon: -46.30, water: 'alagado', expiresAt: now + 1 };
  assert.equal(liveStatus(point, [near], [], now).flooded, true);
  assert.equal(liveStatus(point, [far], [], now).flooded, false);
  assert.equal(liveStatus(point, [{ ...near, expiresAt: now - 1 }], [], now).flooded, false);
});

test('"Agora" pega a hora atual e as 2 seguintes, virando o dia', () => {
  const h = [...day('2026-12-16'), ...day('2026-12-17')];
  const w = periodWindow(h, 'agora', '2026-12-16T23:20');
  assert.deepEqual(w.hours.map((x) => x.time), ['2026-12-16T23:00', '2026-12-17T00:00', '2026-12-17T01:00']);
});
