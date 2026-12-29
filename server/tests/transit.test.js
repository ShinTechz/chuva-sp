import test from 'node:test';
import assert from 'node:assert/strict';
import { fromItinerary, usable } from '../sources/transit.js';

const p = (name) => ({ name });
const geo = { legGeometry: { points: 'bomul@nt}jwAiF[ax@aFm@A', precision: 6 } };
const it = { startTime: '2026-12-29T09:39:00Z', endTime: '2026-12-29T10:01:00Z', legs: [
  { ...geo, mode: 'WALK', from: p('START'), to: p('Av. General Francisco Glicério, 213 - Gonzaga, Santos - SP, 11065-402, Brasil'), duration: 180, startTime: '2026-12-29T09:39:00Z', endTime: '2026-12-29T09:42:00Z' },
  { ...geo, mode: 'BUS', routeShortName: '927', headsign: 'PONTA DA PRAIA', from: p('Av. General Francisco Glicério, 213'), to: p('Avenida Afonso Pena, nº 88'), duration: 300, startTime: '2026-12-29T09:42:00Z', endTime: '2026-12-29T09:47:00Z', intermediateStops: [{}, {}] },
  { ...geo, mode: 'SUBWAY', routeShortName: 'L1', from: p('Sé'), to: p('END'), duration: 600, startTime: '2026-12-29T09:51:00Z', endTime: '2026-12-29T10:01:00Z' },
] };

test('transporte público: horários de São Paulo, espera no tempo total e metrô fora da conta de alagamento', () => {
  const r = fromItinerary(it, Date.parse('2026-12-29T09:30:00Z'));
  assert.deepEqual([r.leaveAt, r.arriveAt, r.durationS], ['06:39', '07:01', 31 * 60]);
  assert.equal(r.roads[0][0], '927 + L1');
  assert.equal(r.legs[0].to, 'Av. General Francisco Glicério, 213 - Gonzaga');
  assert.deepEqual([r.legs[1].name, r.legs[1].start, r.legs[1].stops], ['927', '06:42', 3]);
  assert.equal(r.streets.length, 2);
  assert.equal(r.legs[2].to, 'o destino');
  assert.ok(r.steps.every((s) => s.at < r.coords.length));
  const change = { ...it, legs: [it.legs[1], { ...it.legs[0], legGeometry: { points: '' } }, it.legs[2]] }; // baldeação dentro da estação
  assert.ok(usable(change) && fromItinerary(change, 0).coords.length);
  assert.ok(!usable({ legs: [{ ...it.legs[1], legGeometry: null }] }));
  assert.match(r.steps[1].text, /Pegue 927, sentido PONTA DA PRAIA, às 06:42/);
  assert.equal(fromItinerary(it, 0, Date.parse('2026-12-29T10:15:00Z')).durationS, 36 * 60); // chegar até 07:15: conta desde a saída, 06:39
});
