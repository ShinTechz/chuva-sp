import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rainScore, routeCost, isWet, reasonOf, heatIndex, heatScore, exposure, explain, departures } from '../lib/zones.js';
import { lineInPolygons, simplifyRing } from '../lib/geo.js';
import { createReportStore } from '../reports.js';
import { whereAmI } from '../../src/lib/locate.js';
import { fieldPoints, sampleField, zoneLevel } from '../../src/map/zoneField.js';

test('nota da chuva segue as classes da OMM', () => {
  assert.deepEqual([0, 0.2, 2.5, 10, 40, null].map(rainScore), [0, 1, 2, 3, 3, 0]);
});

test('ordem das rotas: rua alagada, depois chuva forte em lugar que já alagou, depois tempo', () => {
  const by = new Map([['a', { status: 'alagado' }], ['b', { status: 'risco' }]]);
  const cost = (hazards, durationS) => routeCost({ hazards, durationS }, by);
  assert.ok(cost(['a'], 600) > cost(['b', 'b'], 9000));
  assert.ok(cost(['b'], 600) > cost([], 9000));
  assert.ok(cost([], 700) > cost([], 600));
});

test('com chuva o registro pesa, sem chuva vale o tempo', () => {
  const r = (min, places, over) => ({ durationS: min * 60, places, hazards: [], exposure: { known: true, maxMm: 3.4, maxProb: 90 }, ...over });
  const best = (wet, ...l) => l.toSorted((a, b) => routeCost(a, new Map(), wet) - routeCost(b, new Map(), wet))[0];
  const fast = r(17, 2), one = r(19, 1), none = r(19, 0);
  assert.equal(best(true, fast, one, none), none);
  assert.equal(best(false, fast, one, none), fast);
  assert.equal(best(true, fast, r(23, 1)), fast); // 6 min por 1 registro: não compensa
  assert.equal(best(false, r(17.2, 2), r(17.4, 0)).places, 0); // mesmos minutos: desempata
  assert.deepEqual([{ known: true, maxMm: 2, maxProb: 0 }, { known: true, maxMm: 0, maxProb: 60 }, { known: true, maxMm: 1.9, maxProb: 59 }, { known: false }].map(isWet), [true, true, false, null]);
  assert.equal(reasonOf([one, fast], new Map(), true), 'Chuva de até 3,4 mm/h no caminho, medida ou prevista: escolhi a rota com 1 registro de alagamento em vez de 2, +2 min.');
  assert.match(reasonOf([fast, r(30, 0)], new Map(), true), /nenhum registro de alagamento leva 13 min a mais/);
  assert.match(reasonOf([r(19, 0, { gapM: 900 })], new Map(), true), /parte do caminho não tem dados/);
  assert.equal(reasonOf([fast, none], new Map(), false), 'Sem chance alta de chuva: escolhi pelo tempo.');
});

test('índice de calor confere com a tabela do NWS', () => {
  // 90 °F com 70% = 105 °F (40,6 °C); 80 °F com 40% = 80 °F (26,7 °C)
  assert.ok(Math.abs(heatIndex(32.22, 70) - 40.6) < 0.6);
  assert.ok(Math.abs(heatIndex(26.67, 40) - 26.7) < 0.6);
  assert.equal(heatIndex(null, 50), null);
  assert.equal(heatScore(32), 2);
});

const hours = (mm) => mm.map((v, i) => ({ time: `2026-12-24T${String(14 + i).padStart(2, '0')}:00`, precipitation: v, probability: 80, heat: 30 }));
const route = (over = {}) => ({ coords: [[-46.6, -23.5], [-46.5, -23.5]], durationS: 1800, hazards: [], ...over });

test('exposição usa a hora em que a pessoa passa', () => {
  const grid = [{ coords: [-46.55, -23.5], hours: hours([0, 12, 0]) }];
  assert.equal(exposure(route(), { grid, start: '2026-12-24T14:00' }).heavyS, 0);
  assert.equal(exposure(route(), { grid, start: '2026-12-24T15:00' }).heavyS, 1800);
  assert.equal(exposure(route(), { grid, start: '2026-12-25T15:00' }).known, false);
});

test('saída com menos chuva: forte pesa antes, empate fica com a mais cedo', () => {
  const go = (mm) => departures(route(), { grid: [{ coords: [-46.55, -23.5], hours: hours(mm) }], start: '2026-12-24T14:10' }).best;
  assert.equal(go([12, 3, 0, 0, 0, 0]), 2);
  assert.equal(go([0, 0, 0, 0, 0, 0]), 0);
});

test('motivos da rota: o que evita e o que custa', () => {
  const by = new Map([['a', { id: 'a', name: 'Rua A', status: 'risco' }]]);
  const why = explain(route({ durationS: 2100 }), route({ hazards: ['a'] }), by, 'auto').map((w) => w.text);
  assert.match(why[0], /Evita um lugar com registro de alagamento e chuva forte: Rua A/);
  assert.match(why[1], /leva 5 min a mais/);
});

test('contorno: a linha que corta conta, a que passa ao lado não', () => {
  const sq = [[[[0, 0], [0.01, 0], [0.01, 0.01], [0, 0.01], [0, 0]]]];
  assert.equal(lineInPolygons([[-0.01, 0.005], [0.02, 0.005]], sq), true);
  assert.equal(lineInPolygons([[-0.01, 0.011], [0.02, 0.011]], sq), false);
  assert.equal(simplifyRing([[0, 0], [0.005, 0], [0.01, 0], [0.01, 0.01], [0, 0.01], [0, 0]], 5).length, 5);
});

test('voto no relato: confirma, nega, um por aparelho, sem expor quem votou', () => {
  let t = 0;
  const s = createReportStore({ ttlMs: 100, now: () => t });
  const r = s.add({ lat: 0, lon: 0, rain: 'forte', water: 'alagado' }, 'santos', 'autor');
  assert.equal('device' in r, false);
  t = 50;
  assert.equal(s.vote(r.id, 'b', true).report.expiresAt, 150);
  t = 60;
  assert.equal(s.vote(r.id, 'b', true).report.expiresAt, 150); // repetir não renova
  assert.equal(s.vote(r.id, 'c', false).removed, false);
  assert.equal(s.vote(r.id, 'c', false).report.gone, 1);
  assert.equal('voters' in s.list()[0], false);
  assert.equal(s.vote(r.id, 'autor', false).removed, true);
  assert.equal(s.vote(r.id, 'b', true), null);
});

test('posição ruim do aparelho perde para o ponto marcado, a boa ganha', async () => {
  const pin = { coords: [-46.6, -23.5] };
  const read = (accuracy) => async () => ({ coords: [-47, -22], accuracy });
  assert.deepEqual((await whereAmI(read(20_000), pin)).coords, pin.coords);
  assert.deepEqual((await whereAmI(read(15), pin)).coords, [-47, -22]);
  assert.equal((await whereAmI(read(20_000), null)).accuracy, 20_000);
  assert.equal((await whereAmI(async () => { throw new Error('negado'); }, pin)).pinned, true);
});

test('zona do mapa: nível da previsão no ponto, nada fora da área coberta', () => {
  const pts = fieldPoints([{ coords: [-46.6, -23.5], rainScore: 0, heatScore: 2, heat: 32 }]);
  assert.equal(zoneLevel(sampleField(pts, [-46.6, -23.5]).rain), 0);
  assert.equal(zoneLevel(sampleField(pts, [-46.6, -23.5]).heat), 2);
  assert.equal(sampleField(pts, [-40, -23.5]), null);
});

test('motivo cita a chance que fez a regra valer, mesmo que ela seja da outra rota', async () => {
  const { reasonOf } = await import('../lib/zones.js');
  const r = (maxProb, places, durationS) => ({ exposure: { known: true, maxMm: 0, maxProb }, places, durationS, hazards: [] });
  assert.match(reasonOf([r(53, 1, 660), r(62, 4, 600)], new Map(), true), /^Chance de chuva de 62%/);
});
