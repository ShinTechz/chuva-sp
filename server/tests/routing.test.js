import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planRoute, pickRoutes, gapsOf, labelRoutes, tradeOff } from '../sources/routing.js';

// codifica [lon,lat] em polyline6 (formato do Valhalla)
const enc1 = (v) => { let n = v < 0 ? ~(v << 1) : v << 1; let s = ''; while (n >= 0x20) { s += String.fromCharCode((0x20 | (n & 0x1f)) + 63); n >>= 5; } return s + String.fromCharCode(n + 63); };
const encode = (coords) => { let pl = 0, po = 0, s = ''; for (const [lon, lat] of coords) { const a = Math.round(lat * 1e6), o = Math.round(lon * 1e6); s += enc1(a - pl) + enc1(o - po); pl = a; po = o; } return s; };
const trip = (coords, time) => ({ trip: { summary: { time, length: 1 }, legs: [{ shape: encode(coords), maneuvers: [] }] } });

function mockValhalla(handler) {
  const calls = [];
  globalThis.fetch = async (url, opt) => {
    const body = JSON.parse(opt.body);
    calls.push(body);
    const r = handler(body, calls.length);
    return { ok: r.status === undefined, status: r.status ?? 200, text: async () => JSON.stringify(r.body ?? r) };
  };
  return calls;
}

const straight = [[-46.33, -23.95], [-46.33, -23.97]];
const detour = [[-46.33, -23.95], [-46.34, -23.96], [-46.33, -23.97]];
const hz = (id, coords, status = 'risco') => ({ id, coords, radiusM: 150, status });

test('rota livre quando não cruza pontos ativos', async () => {
  mockValhalla(() => trip(straight, 600));
  const r = await planRoute({ from: straight[0], to: straight[1], mode: 'auto', hazards: [hz('a', [-46.36, -23.96])] });
  assert.equal(r.outcome, 'livre');
});

test('desvio aceito quando o acréscimo é pequeno', async () => {
  const calls = mockValhalla((b) => (b.exclude_polygons ? trip(detour, 700) : trip(straight, 600)));
  const r = await planRoute({ from: straight[0], to: straight[1], mode: 'auto', hazards: [hz('meio', [-46.33, -23.96])] });
  assert.equal(r.outcome, 'desvio');
  assert.equal(r.alternative.extraS, 100);
  assert.equal(calls[1].exclude_polygons.length, 1);
});

test('com chance alta de chuva, desvia de lugar com registro mesmo sem alerta', async () => {
  const run = (maxProb) => {
    mockValhalla((b) => (b.exclude_polygons ? trip(detour, 720) : trip(straight, 600)));
    return planRoute({ from: straight[0], to: straight[1], mode: 'auto', hazards: [], points: [hz('meio', [-46.33, -23.96], 'normal')], weigh: () => ({ known: true, maxMm: 0, maxProb }) });
  };
  const wet = await run(80), dry = await run(20);
  assert.equal(wet.outcome, 'desvio');
  assert.equal(wet.reason, 'Chance de chuva de 80%: escolhi a rota sem registro de alagamento em vez de 1, +2 min.');
  assert.equal(dry.outcome, 'livre');
});

test('ponto na origem não é evitado nem gera desvio', async () => {
  const calls = mockValhalla(() => trip(straight, 600));
  const r = await planRoute({ from: straight[0], to: straight[1], mode: 'auto', hazards: [hz('origem', straight[0])] });
  assert.equal(r.outcome, 'ponta-em-risco');
  assert.equal(calls.length, 1);
});

test('sem caminho alternativo', async () => {
  mockValhalla((b) => (b.exclude_polygons ? { status: 400, body: { error_code: 442, error: 'No path could be found for input' } } : trip(straight, 600)));
  const r = await planRoute({ from: straight[0], to: straight[1], mode: 'auto', hazards: [hz('meio', [-46.33, -23.96], 'alagado')] });
  assert.equal(r.outcome, 'sem-desvio');
  assert.match(r.note, /Não há caminho/);
});

test('comparação: até 3 rotas diferentes, recomendada primeiro, repetida fica de fora', () => {
  const via = (lon) => [[-46.33, -23.95], ...Array.from({ length: 20 }, (_, i) => [lon, -23.951 - i * 0.0009]), [-46.33, -23.97]];
  const r = (lon, durationS, cost) => ({ coords: via(lon), durationS, distanceM: durationS, cost, roads: [[`Rua ${lon}`, 900]] });
  const fast = r(-46.33, 600, 2400), safe = r(-46.34, 700, 700), twin = r(-46.3401, 710, 710), far = r(-46.36, 900, 900), last = r(-46.39, 990, 990);
  const got = pickRoutes(safe, [fast, safe, twin, far, last]);
  assert.deepEqual(got.map((x) => x.r.durationS), [700, 600, 900]);
  assert.equal(got[0].via, 'Rua -46.34');
});

test('trecho em cidade sem registro de alagamento é avisado', () => {
  const gaps = gapsOf([[-46.27, -23.985], [-46.26, -23.985], [-46.25, -23.985]]); // Guarujá
  assert.deepEqual(gaps.map((g) => g.city), ['Guarujá']);
  assert.deepEqual(gapsOf([[-46.33, -23.95], [-46.33, -23.96]]), []); // Santos tem registros
});

test('nome da rota: o tempo manda, e km a menos só conta se a diferença for real', () => {
  const r = (min, km, known, via) => ({ durationS: min * 60, distanceM: km * 1000, known: Array(known).fill('x'), hazards: [], via });
  const print = [r(93, 79.9, 7, 'Imigrantes'), r(96, 78.7, 7, 'Anchieta'), r(110, 112.1, 3, 'Rodoanel')];
  assert.deepEqual(labelRoutes(print).map((x) => x.label), ['Recomendada e mais rápida', 'Outra opção', 'Menos registros de alagamento']);
  assert.match(tradeOff(print)[0].text, /Rodoanel.*4 lugares a menos.*17 min a mais/);
  assert.deepEqual(labelRoutes([r(20, 9, 0), r(15, 9, 2), r(25, 6, 2)]).map((x) => x.label), ['Recomendada', 'Mais rápida', 'Menor distância']);
});
