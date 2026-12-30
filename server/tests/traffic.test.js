import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.CHUVA_DATA = mkdtempSync(join(tmpdir(), 'chuva-traffic-')); // antes de carregar: nunca o banco de verdade
process.env.TOMTOM_KEY = 'chave-de-teste';
const { planTrip } = await import('../trip.js');
const { withTraffic } = await import('../sources/traffic.js');

const enc1 = (v) => { let n = v < 0 ? ~(v << 1) : v << 1; let s = ''; while (n >= 0x20) { s += String.fromCharCode((0x20 | (n & 0x1f)) + 63); n >>= 5; } return s + String.fromCharCode(n + 63); };
const encode = (coords) => { let pl = 0, po = 0, s = ''; for (const [lon, lat] of coords) { const a = Math.round(lat * 1e6), o = Math.round(lon * 1e6); s += enc1(a - pl) + enc1(o - po); pl = a; po = o; } return s; };
const from = [-46.36, -23.95], to = [-46.36, -23.97], ways = [-46.36, -46.37].map((x) => [from, [x, -23.96], to]);
const trip = (coords, time, length) => ({ summary: { time, length }, legs: [{ shape: encode(coords), maneuvers: [] }] });
/** Valhalla com duas rotas (10 e 12 min); a TomTom responde o que `traffic` disser. */
const world = (traffic, status = 429) => { const asked = []; globalThis.fetch = async (url, opt) => {
  const u = String(url);
  if (u.includes('tomtom')) { const points = JSON.parse(opt.body).supportingPoints; asked.push({ q: new URL(u).searchParams, points }); const s = traffic(points[1].longitude === ways[0][1][0]); return new Response(JSON.stringify({ routes: [{ summary: s }] }), { status: s ? 200 : status }); }
  if (u.endsWith('/route')) { const b = JSON.parse(opt.body); return new Response(JSON.stringify(b.alternates ? { trip: trip(ways[0], 600, 3), alternates: [{ trip: trip(ways[1], 720, 4) }] } : {}), { status: b.alternates ? 200 : 400 }); }
  return new Response('{}', { status: 503 });
}; return asked; };
const go = (more) => planTrip({ from, to, mode: 'auto', period: 'agora', traffic: true, ...more });

test('o trânsito troca a rota mais rápida, vale para a hora pedida e não fica guardado', async () => {
  const asked = world((first) => (first ? { travelTimeInSeconds: 1800, lengthInMeters: 3050 } : { travelTimeInSeconds: 1000, lengthInMeters: 4000 }));
  const a = await go({ inMin: 120 });
  assert.equal(a.traffic, true);
  assert.deepEqual([a.routes[0].durationS, a.routes[0].freeS], [1000, 720]);
  assert.match(asked[0].q.get('departAt'), /^\d{4}-\d\d-\d\dT\d\d:\d\d:00-03:00$/);
  const n = asked.length, by = Date.now() + 3 * 3600_000;
  await go({ inMin: 120, by });
  assert.ok(asked.length > n); // nada de cache
  assert.equal(asked[n].q.get('departAt'), null);
  assert.equal(Date.parse(asked[n].q.get('arriveAt')), Math.floor(by / 1000) * 1000);
});

test('rota que a TomTom não reconhece sai da comparação; a pé e sem pedir, ela nem é consultada', async () => {
  let asked = world((first) => ({ travelTimeInSeconds: first ? 300 : 900, lengthInMeters: first ? 9000 : 4000 }));
  assert.equal((await go()).routes[0].durationS, 900);
  asked = world(() => null);
  await go({ traffic: false }); await go({ mode: 'pedestrian' });
  assert.equal(asked.length, 0);
});

test('viagem que a TomTom recusa sai sem trânsito e não desliga o das outras pessoas', async () => {
  world(() => null, 400);
  assert.equal((await go()).traffic, false);
  world((first) => ({ travelTimeInSeconds: 900, lengthInMeters: first ? 3000 : 4000 }));
  assert.equal((await go()).traffic, true);
});

test('cota esgotada: volta ao tempo de rua livre, diz isso e não insiste', async () => {
  const asked = world(() => null);
  const a = await go();
  assert.deepEqual([a.traffic, a.routes[0].durationS, a.routes[0].freeS], [false, 600, undefined]);
  const n = asked.length;
  await go({ inMin: 5 });
  assert.equal(asked.length, n);
});

test('a cota do dia para antes de gastar a do mês', async (t) => {
  const later = Date.now() + 25 * 3600_000; // outro dia: cota cheia e sem descanso
  t.mock.method(Date, 'now', () => later);
  const asked = world(() => ({ travelTimeInSeconds: 900, lengthInMeters: 3000 }));
  const route = { coords: ways[0], distanceM: 3000, durationS: 600 }, when = { start: '2026-01-01T08:00' };
  assert.equal((await withTraffic(Array(640).fill(route), when)).length, 640);
  assert.equal(await withTraffic([route], when), null);
  assert.equal(asked.length, 640);
});
