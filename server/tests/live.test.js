import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rainStations, riverStations, exactPositions } from '../sources/sibh.js';
import { updated } from '../../src/lib/format.js';
import { areaRain, rainWarnings, riverWarnings } from '../../src/lib/watch.js';
import { levelsOf, plausible } from '../../scripts/bake-rivers.mjs';

const NOW = Date.parse('2026-12-28T14:30:00Z');
const m = (over) => ({ station_prefix_id: '1', station_name: 'Santos (Morro A)', station_owner: 'SABESP', cod_ibge: '3548500', latitude: '-23.95', longitude: '-46.33', measurement_gap: 10, qtd: '6', value: 1.26, max_date: '2026-12-28T14:20:00.000Z', ...over });

test('SP Águas: só pluviômetro de verdade, com leitura nova e hora coberta', () => {
  const got = rainStations([
    m(),
    m({ station_prefix_id: '2', station_owner: 'ANA', value: 9, max_date: '2026-12-28T14:00:00.000Z' }), // mesma estação, leitura mais velha
    m({ station_prefix_id: '3', longitude: '-46.4', station_owner: 'CEMADEN' }),
    m({ station_prefix_id: '4', longitude: '-46.5', station_name: 'Santos (Precipitação Radar X)' }),
    m({ station_prefix_id: '5', longitude: '-46.6', max_date: '2026-08-28T23:50:00.000Z' }),
    m({ station_prefix_id: '6', longitude: '-46.7', qtd: '1' }),
  ], [m({ value: 20 })], 90, NOW);
  assert.deepEqual(got.map((s) => [s.id, s.name, s.city, s.acc.h1, s.acc.h24]), [['sp-1', 'Morro A', 'Santos', 1.3, 20]]);
});

test('posição da estação do CEMADEN vem do SP Águas quando o nome bate', () => {
  const s = [{ name: 'Morro São Bento', ibge: 3548500, coords: null }, { name: 'Outra', ibge: 3548500, coords: [1, 1] }];
  const got = exactPositions(s, [m({ station_owner: 'CEMADEN', station_name: 'Santos (Morro Sao Bento)' })]);
  assert.deepEqual(got.map((x) => x.coords), [[-46.33, -23.95], [1, 1]]);
});

test('rio: cota oficial em ordem, senão não entra', () => {
  assert.deepEqual(levelsOf([{ values: { attention: '350', alert: '400', emergency: '450', extravasation: '500' } }]), [350, 400, 450, 500]);
  assert.deepEqual(levelsOf([{ values: { attention: '', extravasation: '345' } }]), [null, null, null, 345]);
  assert.equal(levelsOf([{ values: { attention: '391' } }]), null); // sem transbordamento
  assert.equal(levelsOf([{ values: { attention: '600', extravasation: '500' } }]), null);
  assert.equal(plausible([240, 260, 280, 301], Array(30).fill(330)), false); // sempre acima: régua diferente
  assert.equal(plausible([null, null, null, 733294], Array(30).fill(73200)), false); // unidade diferente
  assert.equal(plausible([240, 260, 280, 301], [...Array(20).fill(120), ...Array(10).fill(310)]), true);
  const state = (v) => riverStations([m({ min_value: v })], { 1: [350, 400, 450, 500] }, 90, NOW).map((r) => [r.state, r.leftM])[0];
  assert.deepEqual([state(100), state(410), state(520)], [['normal', 4], ['alerta', 0.9], ['acima', -0.2]]);
  assert.deepEqual(riverStations([m({ min_value: 520 })], {}, 90, NOW), []);
});

test('aviso: chuva que sobe de classe perto da pessoa ou da rota', () => {
  const s = (h1, over) => ({ id: 'x', name: 'X', online: true, coords: [-46.33, -23.95], lastReadingAt: '2026-12-28T14:20:00Z', acc: { h1 }, ...over });
  const me = [{ where: 'de você', coords: [-46.34, -23.95], maxM: 5000 }];
  const before = (h1) => new Map([['x', s(h1)]]);
  const n = (st, old, spots = me) => rainWarnings([st], old, spots, NOW).length;
  assert.equal(n(s(3), before(0.4)), 1); // fraca -> moderada
  assert.equal(n(s(4), before(3)), 0); // mesma classe
  assert.equal(n(s(3), null), 0); // acabou de abrir: moderada não interrompe
  assert.equal(n(s(12), null), 1); // forte, sim
  assert.equal(n(s(12, { coords: [-46.5, -23.95] }), before(0)), 0); // longe
  assert.equal(n(s(12, { lastReadingAt: '2026-12-28T13:00:00Z' }), before(0)), 0); // leitura velha
  assert.equal(n(s(12), before(0), [{ where: 'da sua rota', line: [[-46.4, -23.955], [-46.3, -23.955]], maxM: 2000 }]), 1);
  assert.equal(riverWarnings([s(0, { state: 'emergencia' }), s(0, { state: 'atencao' })], me, NOW).length, 1);
});

test('resumo da área: a idade vale para todas as leituras contadas', () => {
  const s = (min, h1 = 0, online = true) => ({ online, acc: { h1 }, lastReadingAt: new Date(NOW - min * 60_000).toISOString() });
  const age = (list) => { const r = areaRain(list, NOW); return [r.n, r.wet, r.at && (NOW - Date.parse(r.at)) / 60_000]; };
  assert.deepEqual(age([s(6), s(16), s(56)]), [2, 0, 16]); // seca e velha fica fora
  assert.deepEqual(age([s(6), s(36, 2)]), [2, 1, 36]); // chuva medida não some
  assert.deepEqual(age([s(40), s(56)]), [2, 0, 56]); // nenhuma recente
  assert.deepEqual(age([s(6, 1, false)]), [0, 0, null]);
});

test('idade da leitura mostra também a hora da medição', () => {
  const iso = '2026-12-28T17:20:00.000Z', at = Date.parse(iso);
  assert.equal(updated(iso, at + 16 * 60_000), 'atualizado há 16 min (14:20)');
  assert.doesNotMatch(updated(iso, at + 3 * 86400_000), /14:20/);
});
