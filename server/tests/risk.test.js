import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forecastRisk, periodWindow, rainClass, liveStatus } from '../lib/risk.js';

const hours = (date, vals) => vals.map((v, i) => ({ time: `${date}T${String(i).padStart(2, '0')}:00`, precipitation: v, probability: 80 }));
const day = (d) => hours(d, Array(24).fill(0));

test('classificação de chuva', () => {
  assert.equal(rainClass(0), 'seco');
  assert.equal(rainClass(1), 'fraca');
  assert.equal(rainClass(6), 'moderada');
  assert.equal(rainClass(20), 'forte');
  assert.equal(rainClass(null), 'sem-dado');
});

test('período passa para amanhã quando o de hoje já acabou', () => {
  const h = [...day('2026-12-16'), ...day('2026-12-17')];
  assert.equal(periodWindow(h, 'manha', '2026-12-16T07:00').day, 'hoje');
  const w = periodWindow(h, 'manha', '2026-12-16T13:00');
  assert.equal(w.day, 'amanhã');
  assert.equal(w.date, '2026-12-17');
  assert.equal(w.hours.length, 6);
});

test('risco por pico e por soma', () => {
  const p = { tideSensitive: false };
  assert.equal(forecastRisk(p, [{ precipitation: 16, probability: 90 }], [], null).level, 'alto');
  assert.equal(forecastRisk(p, [{ precipitation: 9, probability: 90 }], [], null).level, 'medio');
  assert.equal(forecastRisk(p, Array(6).fill({ precipitation: 2.6, probability: 90 }), [], null).level, 'medio');
  assert.equal(forecastRisk(p, [{ precipitation: 0.5, probability: 90 }], [], null).level, 'nenhum');
});

test('maré alta sobe um nível só em ponto sensível e com chuva na preamar', () => {
  const rain = [{ time: '2026-12-16T15:00', precipitation: 3, probability: 90 }, { time: '2026-12-16T16:00', precipitation: 3, probability: 90 }];
  const tide = [{ time: '2026-12-16T16:00', level: 0.6 }];
  assert.equal(forecastRisk({ tideSensitive: true }, rain, tide, 0.5).level, 'medio');
  assert.equal(forecastRisk({ tideSensitive: false }, rain, tide, 0.5).level, 'baixo');
  // maré alta horas depois da chuva não conta
  const late = [{ time: '2026-12-16T19:00', level: 0.6 }];
  assert.equal(forecastRisk({ tideSensitive: true }, rain, late, 0.5).level, 'baixo');
});

test('pluviômetro com chuva muito forte não marca alagado, só aumenta o risco', () => {
  const point = { coords: [-46.33, -23.96], radiusM: 200 };
  const st = [{ online: true, coords: [-46.331, -23.961], name: 'X', acc: { h1: 25 } }];
  const s = liveStatus(point, [], st, 1);
  assert.equal(s.flooded, false);
  assert.equal(s.heavy.h1, 25);
});

test('probabilidade baixa limita o risco', () => {
  assert.equal(forecastRisk({}, [{ precipitation: 15, probability: 20 }], [], null).level, 'baixo');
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
