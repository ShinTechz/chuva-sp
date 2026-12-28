import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.CHUVA_DATA = mkdtempSync(join(tmpdir(), 'chuva-trip-')); // antes de carregar: nunca o banco de verdade
const { planTrip } = await import('../trip.js');
const { reports } = await import('../store.js');

const enc1 = (v) => { let n = v < 0 ? ~(v << 1) : v << 1; let s = ''; while (n >= 0x20) { s += String.fromCharCode((0x20 | (n & 0x1f)) + 63); n >>= 5; } return s + String.fromCharCode(n + 63); };
const encode = (coords) => { let pl = 0, po = 0, s = ''; for (const [lon, lat] of coords) { const a = Math.round(lat * 1e6), o = Math.round(lon * 1e6); s += enc1(a - pl) + enc1(o - po); pl = a; po = o; } return s; };
const from = [-46.33, -23.95], to = [-46.33, -23.97];
/** Só o serviço de rotas responde; previsão, pluviômetros e avisos estão fora do ar. */
const only = (route) => { globalThis.fetch = async (url, opt) => {
  const body = typeof opt?.body === 'string' ? JSON.parse(opt.body) : null;
  const r = String(url).includes('valhalla') && body ? route(body) : { status: 503, body: {} };
  return { ok: !r.status, status: r.status ?? 200, text: async () => JSON.stringify(r.body), json: async () => r.body };
}; };
const direct = { body: { trip: { summary: { time: 600, length: 1 }, legs: [{ shape: encode([from, to]), maneuvers: [] }] } } };

test('serviço de rotas fora do ar é falha; desvio impossível ainda mostra a rota', async () => {
  only(() => ({ status: 503, body: {} }));
  assert.ok((await planTrip({ from, to, mode: 'pedestrian', period: 'agora' })).failed);

  reports.add({ lat: -23.96, lon: -46.33, rain: 'forte', water: 'alagado' }, 'santos', 'aparelho-um');
  only((b) => (b.exclude_polygons ? { status: 400, body: { error_code: 442, error: 'No path could be found for input' } } : direct));
  const trip = await planTrip({ from, to, mode: 'auto', period: 'agora' });
  assert.equal(trip.failed, undefined);
  assert.equal(trip.outcome, 'sem-desvio');
  assert.equal(trip.routes[0].durationS, 600);
  assert.equal(trip.hazards[0].status, 'alagado');
});

test('despertador: chuva de mentira muda a rota e acorda antes; sem previsão também acorda antes', async () => {
  const { wakeUp } = await import('../lib/wake.js');
  const a = [-46.36, -23.95], b = [-46.36, -23.97]; // longe do relato do teste de cima
  only(() => ({ body: { trip: { ...direct.body.trip, legs: [{ shape: encode([a, b]), maneuvers: [] }] } } }));
  const fake = wakeUp(await planTrip({ from: a, to: b, mode: 'auto', period: 'agora', inMin: 40, fake: true }), true);
  assert.equal(fake.early, true);
  assert.match(fake.title, /^Teste: chuva/);
  assert.match(fake.text, /de mentira/);
  assert.doesNotMatch(fake.text, /medida|prevista/);
  const blind = wakeUp(await planTrip({ from: a, to: b, mode: 'auto', period: 'agora', inMin: 40 }));
  assert.deepEqual([blind.early, blind.title], [true, 'Previsão fora do ar']);
  const dry = { wet: false, reason: 'Sem chance alta de chuva: escolhi pelo tempo.', routes: [{ via: 'Avenida A', durationS: 1200, hazards: [] }] };
  assert.equal(wakeUp(dry).early, false);
  assert.equal(wakeUp({ ...dry, routes: [{ ...dry.routes[0], hazards: ['x'] }] }).early, true);
});
