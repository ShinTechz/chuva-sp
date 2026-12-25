import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planRoute } from '../sources/routing.js';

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
