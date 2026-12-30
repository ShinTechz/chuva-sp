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

test('despertador: chuva de mentira é dita como mentira; sem previsão os minutos ficam em aberto', async () => {
  const { wakeUp } = await import('../lib/wake.js');
  const a = [-46.36, -23.95], b = [-46.36, -23.97]; // longe do relato do teste de cima
  only(() => ({ body: { trip: { ...direct.body.trip, legs: [{ shape: encode([a, b]), maneuvers: [] }] } } }));
  const fake = wakeUp(await planTrip({ from: a, to: b, mode: 'auto', period: 'agora', inMin: 40, fake: true }), { test: true });
  assert.equal(fake.minutes, Math.round(fake.base * (1 / 0.84 - 1))); // só existe uma rota: sobra o que se perde na chuva forte
  assert.match(fake.title, /^Teste: chuva/);
  assert.match(fake.text, /de mentira/);
  assert.doesNotMatch(fake.text, /medida|prevista/);
  const blind = wakeUp(await planTrip({ from: a, to: b, mode: 'auto', period: 'agora', inMin: 40 }));
  assert.deepEqual([blind.minutes, blind.title], [null, 'Previsão fora do ar']);
});

test('fonte recusou o servidor: ele pede a malha ao aparelho, usa e não guarda para os outros', async () => {
  const { wakeUp } = await import('../lib/wake.js');
  const a = [-46.3712, -23.9512], b = [-46.3712, -23.9712];
  const trip = { from: a, to: b, mode: 'auto', period: 'agora', inMin: 40, wait: 2 };
  only(() => ({ body: { trip: { ...direct.body.trip, legs: [{ shape: encode([a, b]), maneuvers: [] }] } } }));
  const { direct: ask } = await planTrip({ ...trip, ask: true });
  const q = new URL(ask.grid).searchParams;
  assert.ok(q.get('longitude').startsWith('-46.37,-46.37,')); // posição arredondada, nunca a exata
  const start = Math.floor(Date.now() / 3600_000) * 3600_000 - 3 * 3600_000;
  const time = Array.from({ length: 24 }, (_, i) => new Date(start + i * 3600_000).toISOString().slice(0, 16));
  const grid = q.get('latitude').split(',').map(() => ({ hourly: { time, precipitation_best_match: time.map(() => 12), precipitation_probability_best_match: time.map(() => 90) } }));
  const wet = await planTrip({ ...trip, found: { grid } });
  assert.equal(wet.wet, true);
  assert.equal(wakeUp(wet).title, 'Chuva no caminho');
  assert.equal((await planTrip(trip)).wet, null);
  assert.equal((await planTrip({ ...trip, found: { grid: grid.slice(1) } })).wet, null); // malha que não confere é descartada
});

test('previsão principal fora do ar para o servidor e o aparelho: o despertador usa a reserva e avisa', async () => {
  const { wakeUp } = await import('../lib/wake.js');
  const a = [-46.4012, -23.9512], b = [-46.4012, -23.9712];
  only(() => ({ body: { trip: { ...direct.body.trip, legs: [{ shape: encode([a, b]), maneuvers: [] }] } } }));
  const rest = globalThis.fetch, start = Math.floor(Date.now() / 3600_000) * 3600_000;
  const timeseries = Array.from({ length: 48 }, (_, i) => ({ time: new Date(start + i * 3600_000).toISOString(), data: { instant: { details: { air_temperature: 25, relative_humidity: 90, wind_speed: 2 } }, next_1_hours: { summary: { symbol_code: 'heavyrain' }, details: { precipitation_amount: 12 } } } }));
  globalThis.fetch = (url, opt) => (String(url).includes('api.met.no') ? Promise.resolve(new Response(JSON.stringify({ properties: { timeseries } }))) : rest(url, opt));
  const wet = wakeUp(await planTrip({ from: a, to: b, mode: 'auto', period: 'agora', inMin: 40, wait: 2 }));
  assert.equal(wet.minutes, Math.round(10 * (1 / 0.84 - 1)));
  assert.match(wet.text, /reserva do MET Norway/);
});
