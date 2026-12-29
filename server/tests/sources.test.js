import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCemadenDate, parseAcc, normalizeStations } from '../sources/cemaden.js';
import { decodePolyline6, haversine, circlePolygon } from '../lib/geo.js';
import { createCache } from '../lib/cache.js';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rmSync, readFileSync } from 'node:fs';

test('data do CEMADEN em UTC', () => {
  assert.equal(parseCemadenDate('16/12/26 09:10'), '2026-12-16T09:10:00.000Z');
  assert.equal(parseCemadenDate('lixo'), null);
});

test('acumulado: "-" é zero, valor inválido é null', () => {
  assert.equal(parseAcc('-'), 0);
  assert.equal(parseAcc(4.34), 4.34);
  assert.equal(parseAcc('abc'), null);
  assert.equal(parseAcc(-1), null);
});

test('normaliza estações, filtra por município e marca offline', () => {
  const region = { cemaden: { ibge: [3548500], staleAfterMin: 90 }, stations: { 1: { coords: [-46.3, -23.9], precision: 'aproximada' } } };
  const now = Date.parse('2026-12-16T09:30:00Z');
  const raw = [
    { idestacao: 1, codibge: 3548500, cidade: 'SANTOS', nomeestacao: 'A', datahoraUltimovalor: '16/12/26 09:10', acc1hr: '-', acc24hr: 3 },
    { idestacao: 2, codibge: 3548500, cidade: 'SANTOS', nomeestacao: 'B', datahoraUltimovalor: '01/11/25 06:10' },
    { idestacao: 3, codibge: 9999999, cidade: 'X', nomeestacao: 'C', datahoraUltimovalor: '16/12/26 09:10' },
  ];
  const s = normalizeStations(raw, region, now);
  assert.equal(s.length, 2);
  assert.equal(s[0].id, '1');
  assert.equal(s[0].online, true);
  assert.deepEqual(s[0].coords, [-46.3, -23.9]);
  assert.equal(s[1].online, false);
  assert.equal(normalizeStations([{ ...raw[0], datahoraUltimovalor: '16/12/26 09:50' }], region, now)[0].online, false); // relógio adiantado
  assert.throws(() => normalizeStations({}, region, now));
});

test('polyline6 do Valhalla', () => {
  // ponto único (-23.9677, -46.3339)
  const enc = (v) => { let n = v < 0 ? ~(v << 1) : v << 1; let s = ''; while (n >= 0x20) { s += String.fromCharCode((0x20 | (n & 0x1f)) + 63); n >>= 5; } return s + String.fromCharCode(n + 63); };
  const str = enc(Math.round(-23.9677 * 1e6)) + enc(Math.round(-46.3339 * 1e6));
  assert.deepEqual(decodePolyline6(str), [[-46.3339, -23.9677]]);
});

test('geo básico', () => {
  const d = haversine([-46.33, -23.96], [-46.33, -23.97]);
  assert.ok(d > 1100 && d < 1120);
  const ring = circlePolygon([-46.33, -23.96], 100, 8);
  assert.deepEqual(ring[0], ring.at(-1));
});

test('cache devolve dado antigo quando a fonte falha', async () => {
  let t = 0;
  const c = createCache(() => t);
  const a = await c.get('k', 10, async () => 'v1');
  assert.equal(a.data, 'v1');
  t = 20;
  const b = await c.get('k', 10, async () => { throw new Error('caiu'); });
  assert.equal(b.data, 'v1');
  assert.equal(b.stale, true);
  assert.match(b.error, /caiu/);
  let tries = 0;
  const again = () => c.get('k', 10, async () => { tries++; return 'v2'; });
  t = 25_000; assert.deepEqual([(await again()).data, tries], ['v1', 0]); // descansando: responde na hora, ainda marcado como antigo
  t = 31_000; assert.deepEqual([(await again()).data, tries], ['v2', 1]);
});

test('cache não cresce sem limite', async () => {
  const c = createCache(() => 0);
  let loads = 0;
  for (let i = 0; i <= 2000; i++) await c.get(`k${i}`, 10, async () => i);
  await c.get('k2000', 10, async () => loads++); await c.get('k0', 10, async () => loads++);
  assert.equal(loads, 1);
});

test('grade de chuva: malha cobre o bbox e resume a janela', async () => {
  const { gridPoints, summarizeGrid } = await import('../sources/rainGrid.js');
  const pts = gridPoints({ bbox: [0, 0, 10, 4], rainGrid: { cols: 5, rows: 2 } });
  assert.equal(pts.length, 10);
  assert.deepEqual(pts[0], [1, 1]);
  const s = summarizeGrid([{ coords: [0, 0], hours: [{ time: 'a', precipitation: 2 }, { time: 'b', precipitation: 5 }, { time: 'c', precipitation: 9 }] }], ['a', 'b']);
  assert.deepEqual([s[0].peak, s[0].sum, s[0].heat], [5, 7, null]);
  assert.ok(s[0].rainScore > 2 && s[0].rainScore < 3); // 5 mm/h: moderada
});

test('cache em disco: guarda só as chaves permitidas e volta depois de reiniciar', async () => {
  const file = join(tmpdir(), `chuva-cache-${process.pid}.json`);
  const opts = { file, keep: (k) => k.startsWith('grid:') };
  const a = createCache(() => 1000, opts);
  await a.get('route:casa', 9000, async () => 'segredo');
  await a.get('grid:sp', 9000, async () => [1]);
  assert.equal(readFileSync(file, 'utf8').includes('segredo'), false);
  const b = createCache(() => 2000, opts);
  assert.deepEqual((await b.get('grid:sp', 9000, async () => { throw new Error('não deveria buscar'); })).data, [1]);
  rmSync(file);
});

test('cache: limite estourado (429) descansa mesmo sem dado', async () => {
  let t = 0, calls = 0;
  const c = createCache(() => t);
  const load = async () => { calls++; throw Object.assign(new Error('HTTP 429'), { status: 429 }); };
  await c.get('k', 1000, load);
  assert.deepEqual(await c.get('k', 1000, load), { data: null, fetchedAt: null, stale: true, error: 'HTTP 429' });
  assert.equal(calls, 1);
  t = 30_001;
  await c.get('k', 1000, load);
  assert.equal(calls, 2);
});

test('cache: recusas também respeitam o teto de chaves', async () => {
  const c = createCache(() => 0);
  let calls = 0;
  const load = async () => { calls++; throw Object.assign(new Error('HTTP 429'), { status: 429 }); };
  for (let i = 0; i <= 2000; i++) await c.get(`k${i}`, 1000, load);
  await c.get('k0', 1000, load); // a mais antiga saiu, então busca de novo
  assert.equal(calls, 2002);
});
