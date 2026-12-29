import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// servidor de verdade com todas as fontes recusando (429), como acontece no Render
const PORT = 41000 + (process.pid % 20000);
const PATH = `http://localhost:${PORT}/api/conditions?region=santos&period=agora`;
let proc;
before(async () => {
  proc = spawn(process.execPath, ['--import', 'data:text/javascript,globalThis.fetch=async()=>new Response("{}",{status:429})', fileURLToPath(new URL('../index.js', import.meta.url))], { env: { ...process.env, PORT, CHUVA_OFFLINE: '1', CHUVA_DATA: mkdtempSync(join(tmpdir(), 'chuva-direct-')) }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((ok, no) => { proc.stdout.on('data', (d) => String(d).includes('API em') && ok()); proc.once('exit', (c) => no(new Error(`servidor saiu com ${c}`))); });
}, { timeout: 15_000 });
after(() => proc.kill());

/** Resposta no formato do Open-Meteo para os pontos da URL, a partir da hora cheia de agora. */
function openMeteo(url) {
  const q = new URL(url).searchParams;
  const start = Math.floor(Date.now() / 3600_000) * 3600_000 - 3 * 3600_000;
  const time = Array.from({ length: 48 }, (_, i) => new Date(start + i * 3600_000).toISOString().slice(0, 16));
  const hourly = { time };
  for (const f of q.get('hourly').split(',')) hourly[`${f}_best_match`] = time.map(() => 30);
  const day = time[0].slice(0, 10);
  const one = { utc_offset_seconds: -10800, hourly, current: { time: time[0], temperature_2m: 30, precipitation: 0, is_day: 1 }, daily: { time: [day], weather_code_best_match: [0], temperature_2m_max_best_match: [31], temperature_2m_min_best_match: [22] } };
  const n = q.get('latitude').split(',').length;
  return n > 1 ? Array(n).fill(one) : one;
}

test('com o servidor recusado, a previsão que o aparelho buscou completa a resposta dele e só dele', async () => {
  const bare = await (await fetch(PATH)).json();
  assert.equal(bare.now, null);
  assert.deepEqual(Object.keys(bare.direct).sort(), ['forecast', 'spot', 'tempo']);

  const found = Object.fromEntries(Object.entries(bare.direct).map(([k, url]) => [k, openMeteo(url)]));
  const full = await (await fetch(PATH, { method: 'POST', body: JSON.stringify(found) })).json();
  assert.equal(full.now.now.temp, 30);
  assert.equal(full.hourly[0].mm, 30);
  assert.ok(full.forecast && Object.keys(full.windows).length);
  assert.deepEqual(full.direct, {});

  const other = await (await fetch(PATH)).json();
  assert.equal(other.now, null);
  assert.equal(other.forecast, null);
});

test('dado torto do aparelho não derruba a resposta', async () => {
  const long = openMeteo('http://x/?hourly=precipitation&latitude=1');
  long.hourly.time = Array(5000).fill(long.hourly.time[0]);
  const hidden = openMeteo('http://x/?hourly=precipitation&latitude=1'); // série longa escondida no nome de um modelo
  hidden.hourly.time_best_match = long.hourly.time;
  hidden.hourly.precipitation_best_match = long.hourly.time.map(() => 1);
  for (const found of [{ tempo: 1, spot: 'x', forecast: [{}] }, { tempo: long, spot: long }, { tempo: hidden, spot: hidden }, null]) {
    const r = await fetch(PATH, { method: 'POST', body: JSON.stringify(found) });
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.equal(body.now, null);
    assert.equal(body.hourly, null);
  }
});

test('zonas do mapa: recusado, o servidor diz o que buscar e monta com o que o aparelho trouxe', async () => {
  const url = PATH.replace('conditions', 'zones');
  const bare = await fetch(url);
  assert.equal(bare.status, 502);
  const { direct } = await bare.json();
  const full = await fetch(url, { method: 'POST', body: JSON.stringify({ grid: openMeteo(direct.grid) }) });
  assert.equal(full.status, 200);
  assert.equal((await full.json()).points[0].peak, 30);
  assert.equal((await fetch(url)).status, 502);
});
