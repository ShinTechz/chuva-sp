import { test } from 'node:test';
import assert from 'node:assert/strict';
import { outlook, measuredNow, groupAlerts } from '../../src/lib/outlook.js';
import { cityHours } from '../sources/rainGrid.js';
import { zoneValues } from '../../src/map/zoneField.js';

/** 24 h a partir das 10h, com exceções por índice */
const day = (over = {}, base = { mm: 0, prob: 0, heat: 26 }) => Array.from({ length: 24 }, (_, i) => ({ time: `2026-12-${10 + i < 24 ? 25 : 26}T${String((10 + i) % 24).padStart(2, '0')}:00`, ...base, ...over[i] }));
const fill = (a, b, v) => Object.fromEntries(Array.from({ length: b - a + 1 }, (_, i) => [a + i, v]));

test('resposta: calor extremo com fim', () => {
  assert.equal(outlook(day({ ...fill(0, 9, { heat: 36 }), ...fill(1, 6, { heat: 42 }), 4: { heat: 44 } })).title, 'Calor extremo das 11h às 17h');
});

test('resposta: chuva agora vem antes de calor depois', () => {
  assert.equal(outlook(day({ ...fill(0, 2, { mm: 12, prob: 80 }), ...fill(22, 23, { heat: 34 }) })).title, 'Chuva forte prevista até 13h');
});

test('resposta: dia livre, dia todo ruim, só chance e sem dado', () => {
  assert.equal(outlook(day()).tone, 'ok');
  assert.equal(outlook(day({}, { mm: 0, prob: 0, heat: 38 })).title, 'Calor forte nas próximas 24 h');
  assert.equal(outlook(day(fill(4, 5, { prob: 70 }))).title, '70% de chance de chuva das 14h às 16h');
  assert.equal(outlook(null), null);
});

test('resposta: garoa o dia todo é garoa', () => {
  const o = outlook(day({ ...fill(0, 14, { mm: 0.5, prob: 100 }), ...fill(15, 18, { prob: 70 }) }));
  assert.deepEqual([o.title, o.action], ['Garoa prevista até amanhã 1h', 'Leve guarda-chuva.']);
});

test('medido agora: o pluviômetro ligado mais perto, ou nada', () => {
  const s = (name, lon, online, acc) => ({ name, coords: [lon, -23.9], online, acc, lastReadingAt: 'x' });
  const list = [s('longe', -46.36, true, { h1: 5 }), s('desligado', -46.3, false, { h1: 9 }), s('perto', -46.31, true, { h1: 0, h24: 3.2 })];
  assert.deepEqual(measuredNow(list, [-46.3, -23.9]), { text: 'Sem chuva medida na última hora, 3,2 mm em 24 h', name: 'perto', at: 'x' });
  assert.equal(measuredNow(list, [-48, -23.9]), null);
});

test('avisos do mesmo assunto viram uma linha, o mais grave primeiro', () => {
  const a = (id, title, severity, start, end) => ({ id, title, severity, start, end });
  const g = groupAlerts([a(1, 'Tempestade', 'Perigo Potencial', '2026-12-26 00:00', '2026-12-26 23:59'), a(2, 'Tempestade', 'Perigo Potencial', '2026-12-27 00:00', '2026-12-27 23:59'), a(3, 'Onda de Calor', 'Grande Perigo', '2026-12-23 12:25', '2026-12-28 18:00')], '2026-12-25T10:00');
  assert.deepEqual(g.map((x) => `${x.title}: ${x.when}`), ['Onda de Calor: até 28/12', 'Tempestade: 26/12 e 27/12']);
});

test('horas da cidade usam o pior ponto; fora da série, null', () => {
  const p = (heat, precipitation) => ({ coords: [0, 0], hours: [{ time: '2026-12-25T10:00', precipitation, probability: 70, heat }] });
  const [h] = cityHours([p(30, 0), p(35, 5)], '2026-12-25T10:40');
  assert.deepEqual([h.heat, h.mm, h.prob], [35, 5, 70]);
  assert.equal(cityHours([p(30, 0)], '2026-12-27T10:40'), null);
  assert.equal(cityHours(null, '2026-12-25T10:40'), null);
});

test('valores do mapa: só em zona, só em terra', () => {
  const sq = [[[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]]];
  const pt = (coords, heatScore, rainScore = 0) => ({ coords, heat: 36.4, peak: 6, prob: 70, heatScore, rainScore });
  const show = { rain: true, heat: true };
  assert.deepEqual(zoneValues([pt([1, 1], 2), pt([5, 5], 2), pt([1, 1.5], 0)], sq, show).map((v) => v.text), ['36°']);
  assert.equal(zoneValues([pt([1, 1], 2, 2)], sq, show)[0].text, '6 mm/h');
});
