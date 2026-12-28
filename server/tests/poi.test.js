import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCache } from '../lib/cache.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toPois, withoutClosed } from '../sources/poi.js';
import { fromNow } from '../sources/weather.js';

const now = Date.parse('2026-12-28T12:00:00Z');
const el = (id, name, tags, timestamp, lon = -46.33, lat = -23.96) => ({ type: 'node', id, lon, lat, timestamp, tags: { name, ...tags } });

test('comércio sem edição há mais de 12 meses não aparece; escola aparece', () => {
  const got = toPois([
    el(1, 'Velho', { shop: 'clothes' }, '2025-11-01T00:00:00Z'), el(2, 'Novo', { shop: 'supermarket' }, '2026-06-01T00:00:00Z'),
    el(3, 'Colégio', { amenity: 'school' }, '2014-01-01T00:00:00Z'), el(4, 'Conferido', { amenity: 'cafe', check_date: '2026-09-01' }, '2025-01-01T00:00:00Z'), el(5, 'Vazio', { shop: 'vacant' }, '2026-06-01T00:00:00Z'),
  ], now);
  assert.deepEqual(got.map((p) => `${p.name} ${p.kind}`), ['Novo mercado', 'Colégio escola', 'Conferido cafe']);
});

test('lugar que o usuário avisou que fechou some, e o mesmo nome em outro ponto fica', () => {
  const list = [{ title: 'Restaurante Nagoya', coords: [-46.32002, -23.96847] }, { title: 'Nagoya Temakeria', coords: [-46.3150, -23.9700] }];
  assert.deepEqual(withoutClosed(list, (x) => x.title).map((x) => x.title), ['Nagoya Temakeria']);
});

test('as horas do cartão começam na hora de agora', () => {
  const w = { hours: ['09', '10', '11'].map((h) => ({ time: `2026-12-28T${h}:00` })), days: [{ date: '2026-12-27' }, { date: '2026-12-28' }] };
  const r = fromNow(w, '2026-12-28T10:40');
  assert.equal(r.hours[0].time, '2026-12-28T10:00');
  assert.equal(r.days[0].date, '2026-12-28');
  assert.equal(fromNow(w, '2026-12-29T10:00'), null);
});

test('cache em disco: lugares duram 7 dias, previsão só 6 horas', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'chuva-')), 'c.json');
  const make = (t) => createCache(() => t, { file, keep: () => true });
  const down = () => Promise.reject(new Error('fora do ar'));
  const day = 24 * 3600_000, a = make(day);
  await a.get('poi:1:1', 1, async () => ['loja']); await a.get('grid:sp', 1, async () => ['chuva']);
  const b = make(3 * day);
  assert.deepEqual([(await b.get('poi:1:1', 1, down)).data, (await b.get('grid:sp', 1, down)).data], [['loja'], null]);
});
