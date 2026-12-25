import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateReport, createRateLimiter, createReportStore } from '../reports.js';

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

test('voto: confirmar renova, negar remove com duas pessoas ou com quem relatou', () => {
  let t = 0;
  const s = createReportStore({ file: null, ttlMs: 100, now: () => t });
  const clean = { lat: 1, lon: 1, rain: 'nao', water: 'alagado' };
  const a = s.add(clean, 'santos', 'autor');
  assert.equal(a.device, undefined);
  t = 60;
  const ok = s.vote(a.id, 'santos', 'p1', true);
  assert.equal(ok.report.still, 1);
  assert.equal(ok.report.votes, undefined);
  t = 120;
  assert.equal(s.list('santos').length, 1);
  assert.equal(s.vote(a.id, 'santos', 'p2', false).removed, false);
  assert.equal(s.vote(a.id, 'santos', 'p2', false).removed, false);
  assert.equal(s.vote(a.id, 'santos', 'p3', false).removed, false);
  assert.equal(s.vote(a.id, 'santos', 'p4', false).removed, true);
  assert.equal(s.vote(a.id, 'santos', 'p5', true), null);
  const b = s.add(clean, 'santos', 'autor');
  assert.equal(s.vote(b.id, 'santos', 'autor', false).removed, true);
});
