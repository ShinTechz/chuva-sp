import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateReport, createRateLimiter, createReportStore } from '../reports.js';
import { networkOf } from '../respond.js';

const region = { name: 'Santos', bbox: [-46.42, -24.01, -46.26, -23.9] };

test('valida relato', () => {
  assert.deepEqual(validateReport({ lat: -23.96, lon: -46.33, rain: 'forte', water: 'alagado' }, region), { lat: -23.96, lon: -46.33, rain: 'forte', water: 'alagado' });
  assert.throws(() => validateReport({ lat: -22, lon: -46.33, rain: 'forte', water: 'alagado' }, region), /fora da área/);
  assert.throws(() => validateReport({ lat: -23.96, lon: -46.33, rain: 'x', water: 'alagado' }, region), /chovendo/);
  assert.throws(() => validateReport(null, region));
});

test('limite por dispositivo e intervalo mínimo', () => {
  let t = 0;
  const lim = createRateLimiter({ max: 2, windowMs: 1000, minIntervalMs: 100 }, () => t);
  assert.ok(lim.check('a').ok); lim.hit('a');
  t = 50; assert.equal(lim.check('a').ok, false);
  t = 200; assert.ok(lim.check('a').ok); lim.hit('a');
  t = 400; assert.equal(lim.check('a').ok, false);
  t = 1300; assert.ok(lim.check('a').ok);
});

test('relatos expiram', () => {
  let t = 0;
  const s = createReportStore({ file: null, ttlMs: 100, now: () => t });
  const r = s.add({ lat: 1, lon: 1, rain: 'nao', water: 'seco' }, 'santos');
  assert.equal(s.list('santos').length, 1);
  t = 150;
  assert.equal(s.list('santos').length, 0);
  assert.deepEqual(s.sweep(), [r.id]);
});

test('trocar o voto não renova o relato de novo', () => {
  let t = 0;
  const store = createReportStore({ ttlMs: 100, now: () => t });
  const { id } = store.add({ lat: 0, lon: 0, rain: 'forte', water: 'alagado' }, 'santos', 'dono');
  t = 50; assert.equal(store.vote(id, 'outro', true).report.expiresAt, 150);
  t = 90; store.vote(id, 'outro', false);
  assert.equal(store.vote(id, 'outro', true).report.expiresAt, 150);
});

test('a rede do IPv6 são os 64 primeiros bits', () => {
  assert.equal(networkOf('::ffff:10.0.0.7'), '10.0.0.7');
  assert.equal(networkOf('2001:db8:1:2:aaaa::1'), networkOf('2001:0db8:1:2:bbbb:cccc:dddd:eeee'));
  assert.notEqual(networkOf('2001:db8:1:2::1'), networkOf('2001:db8:1:3::1'));
  assert.equal(networkOf('::1'), '0:0:0:0::/64');
});
