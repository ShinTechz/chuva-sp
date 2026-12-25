import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pastFromAcc, nextHours, gaugeSeries, nearestGridPoint } from '../lib/series.js';

test('passado do pluviômetro sai das diferenças entre acumulados', () => {
  const p = pastFromAcc({ h1: 4, h3: 10, h6: 13 });
  assert.deepEqual(p.map((x) => x.mm), [1, 1, 1, 3, 3, 4]);
  assert.equal(p.reduce((a, b) => a + b.mm, 0), 13);
  assert.equal(pastFromAcc({ h1: 0, h3: null, h6: 2 }), null);
  // acumulado inconsistente (arredondamento da fonte) nunca vira chuva negativa
  assert.ok(pastFromAcc({ h1: 2, h3: 1.9, h6: 1.9 }).every((x) => x.mm >= 0));
});

test('previsão do pluviômetro vem do ponto mais próximo da grade, a partir da hora atual', () => {
  const hours = Array.from({ length: 30 }, (_, i) => ({ time: `2026-12-16T${String(i % 24).padStart(2, '0')}:00`.replace('16T0', i >= 24 ? '17T0' : '16T0'), precipitation: i }));
  const grid = [{ coords: [-46.30, -23.95], hours }, { coords: [-46.40, -23.95], hours: hours.map((h) => ({ ...h, precipitation: 0 })) }];
  assert.equal(nearestGridPoint(grid, [-46.31, -23.95]), grid[0]);
  const n = nextHours(grid[0], '2026-12-16T14:37');
  assert.equal(n.length, 6);
  assert.equal(n[0].time, '2026-12-16T14:00');
  assert.equal(n[0].mm, 14);
  const s = gaugeSeries({ online: true, coords: [-46.31, -23.95], acc: { h1: 1, h3: 1, h6: 1 } }, grid, '2026-12-16T14:37');
  assert.equal(s.past.length, 6);
  assert.equal(s.next.length, 6);
  assert.equal(gaugeSeries({ online: false }, grid, '2026-12-16T14:37'), null);
});
