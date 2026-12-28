import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newsDue } from '../news.js';
import { cityAt, cityList, getRegion, loadNews } from '../regions/index.js';
import { reportHazards } from '../lib/risk.js';
import { alertsFor } from '../sources/inmet.js';
import { locate, locateError } from '../../src/lib/locate.js';

test('os 645 municípios, com ponto no contorno certo', () => {
  assert.equal(cityList.length, 645);
  assert.equal(new Set(cityList.map((c) => c.id)).size, 645);
  assert.equal(cityAt([-46.3336, -23.9608]), 'santos');
  assert.equal(cityAt([-46.6333, -23.5505]), 'sao-paulo');
  assert.equal(cityAt([-43.2, -22.9]), null); // Rio de Janeiro
});

test('região gerada: zonas dentro da cidade, maré só no litoral, Santos com a curadoria', () => {
  const camp = getRegion('campinas');
  assert.equal(camp.zones[0].id, 'centro');
  assert.ok(camp.zones.every((z) => cityAt(z.coords) === 'campinas'));
  assert.equal(camp.tide, null);
  assert.ok(getRegion('ubatuba').tide);
  assert.equal(getRegion('santos').zones[0].id, 'orla');
  assert.equal(getRegion('nao-existe'), null);
});

test('relato de alagamento vira ponto só longe dos conhecidos', () => {
  const r = (lon, water = 'alagado') => ({ id: `${lon}${water}`, lon, lat: -23.5, water, expiresAt: 10 });
  const points = [{ coords: [-46.6, -23.5], radiusM: 100 }];
  const out = reportHazards([r(-46.6), r(-46.7), r(-46.8, 'pocas')], points, 1);
  assert.deepEqual(out.map((h) => h.coords[0]), [-46.7]);
  assert.equal(out[0].status, 'alagado');
});

test('avisos do INMET: chuva e calor, da cidade, ainda válidos e próximos', () => {
  const a = (id, ibge, end, closed = false, title = 'Tempestade', start = '2026-12-24 00:00') => ({ id, ibge: [ibge], end, closed, title, start });
  const list = [a(1, 35, '2026-12-24 23:59'), a(2, 35, '2026-12-24 08:00'), a(3, 31, '2026-12-24 23:59'), a(4, 35, '2026-12-24 23:59', true), a(5, 35, '2026-12-28 18:00', false, 'Onda de Calor'), a(6, 35, '2026-12-30 23:59', false, 'Tempestade', '2026-12-30 00:00')];
  assert.deepEqual(alertsFor(list, 35, '2026-12-24T22:00').map((x) => x.id), [1, 5]);
});

test('localização espera a leitura mais precisa e não fica com a primeira', async () => {
  const pos = (longitude, accuracy) => ({ coords: { longitude, latitude: -23.5, accuracy } });
  const geo = (reads) => ({ watchPosition: (ok) => { reads.forEach(([ms, p]) => setTimeout(() => ok(p), ms)); return 1; }, clearWatch() {} });
  assert.deepEqual(await locate(geo([[1, pos(-46, 2000)], [10, pos(-46.6, 12)]]), 200), { coords: [-46.6, -23.5], accuracy: 12 });
  // o modo preciso falha: tenta o comum; permissão negada não insiste
  const modes = [];
  const fail = (code) => ({ watchPosition: (ok, no, o) => { modes.push(o.enableHighAccuracy); setTimeout(() => (o.enableHighAccuracy ? no({ code }) : ok(pos(-46.6, 20))), 1); return 1; }, clearWatch() {} });
  assert.equal((await locate(fail(2), 50)).accuracy, 20);
  await assert.rejects(locate(fail(1), 50), (e) => /bloqueada/.test(locateError(e, true)));
  assert.deepEqual(modes, [true, false, true]);
  assert.equal((await locate(geo([[1, pos(-46, 2000)], [10, pos(-46.1, 900)]]), 60)).accuracy, 900);
});

test('notícias: ler de novo não duplica ponto nem histórico', () => {
  const count = () => ['santos', 'capivari', 'campinas'].map((c) => getRegion(c).floodPoints).map((l) => [l.length, l.reduce((n, p) => n + (p.evidence?.length || 0), 0)]);
  const before = count();
  loadNews(); loadNews();
  assert.deepEqual(count(), before);
  assert.ok(getRegion('capivari').floodPoints.some((p) => p.auto && p.line.length));
});

test('notícias: coleta quando nunca rodou ou passou um dia', () => {
  const now = Date.parse('2026-12-28T12:00:00Z');
  assert.deepEqual([null, '2026-12-27T11:00:00Z', '2026-12-28T01:00:00Z'].map((t) => newsDue(t, now)), [true, true, false]);
});
