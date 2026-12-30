import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.CHUVA_DATA = mkdtempSync(join(tmpdir(), 'chuva-met-')); // antes de carregar: nunca o banco de verdade
const { backupGrid, backupWeather, codeOf, parseMet } = await import('../sources/metNorway.js');
const { conditions } = await import('../conditions.js');
const { getRegion } = await import('../regions/index.js');

const met = (mm) => {
  const start = Math.floor(Date.now() / 3600_000) * 3600_000;
  return { properties: { timeseries: Array.from({ length: 50 }, (_, i) => ({ time: new Date(start + i * 3600_000).toISOString().replace('.000', ''), data: { instant: { details: { air_temperature: 28, relative_humidity: 80, wind_speed: 5 } }, ...(i < 48 && { next_1_hours: { summary: { symbol_code: 'heavyrain' }, details: { precipitation_amount: mm } } }) } })) } };
};
/** Só o MET Norway responde. */
const only = (reply) => { const urls = []; globalThis.fetch = async (url) => { const ok = String(url).includes('api.met.no'); if (ok) urls.push(String(url)); const r = ok && reply(String(url)); return new Response(JSON.stringify(r || {}), { status: r ? 200 : 503 }); }; return urls; };

test('horas do MET Norway viram horário de São Paulo, sem inventar chance de chuva', () => {
  const raw = met(3); raw.properties.timeseries[0].time = '2026-12-30T01:00:00Z';
  const hours = parseMet(raw);
  assert.equal(hours.length, 48);
  assert.equal(hours[0].time, '2026-12-29T22:00');
  assert.deepEqual([hours[0].precipitation, hours[0].probability, hours[0].wind, hours[0].day], [3, null, 18, false]);
  assert.throws(() => parseMet({}), /vazia/);
  assert.deepEqual(['clearsky_day', 'lightrainshowers_night', 'rain', 'heavyrainandthunder', 'novo'].map(codeOf), [0, 61, 63, 95, null]);
});

test('viagem longa cabe no limite de pedidos e leva sempre as duas pontas; ponto sem resposta não vira "sem chuva"', async () => {
  const points = Array.from({ length: 139 }, (_, i) => [-46 - i / 100, -23]);
  const urls = only(() => met(1));
  const grid = await backupGrid(points);
  assert.ok(urls.length <= 18);
  assert.deepEqual(grid.data.slice(0, 2).map((g) => g.coords), points.slice(0, 2));
  only((u) => (u.includes('lon=-40.00') ? null : met(1)));
  assert.equal(await backupGrid([[-41, -23], [-40, -23]]), null);
});

test('com a fonte principal fora do ar, a cidade usa a reserva e diz de onde veio', async () => {
  only(() => met(12));
  const c = await conditions(getRegion('santos'), 'agora');
  assert.equal(c.hourly[0].mm, 12);
  assert.ok(Object.keys(c.windows).length);
  assert.ok(c.sources.some((s) => s.name.startsWith('MET Norway')));
  assert.ok(c.direct.forecast && c.direct.spot); // o aparelho ainda tenta a principal
  const w = (await backupWeather([-46.33, -23.96])).data;
  assert.deepEqual([w.now.temp, w.hours[0].mm, w.hours[0].prob, w.days, w.backup], [28, 12, null, [], true]);
});
