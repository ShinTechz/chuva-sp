import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

// sobe o servidor de verdade numa porta e num banco só do teste; só testa o que não depende de fonte externa
const PORT = 20000 + (process.pid % 20000);
const BASE = `http://localhost:${PORT}`;
const SANTOS = '-46.33,-23.96', RIO = '-43.2,-22.9';
let proc;

before(async () => {
  proc = spawn(process.execPath, [fileURLToPath(new URL('../index.js', import.meta.url))], { env: { ...process.env, PORT, CHUVA_OFFLINE: '1', CHUVA_DATA: mkdtempSync(join(tmpdir(), 'chuva-api-')) }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((ok, no) => { proc.stdout.on('data', (d) => String(d).includes('API em') && ok()); proc.once('exit', (c) => no(new Error(`servidor saiu com ${c}`))); });
}, { timeout: 15_000 });
after(() => proc.kill());

const call = async (path, { device, body, method = body === undefined ? 'GET' : 'POST' } = {}) => {
  const r = await fetch(BASE + path, { method, body: typeof body === 'string' ? body : body && JSON.stringify(body), headers: device ? { 'x-device-id': device } : {} });
  return { status: r.status, body: await r.json() };
};
const report = { lat: -23.96, lon: -46.33, rain: 'forte', water: 'alagado' };

test('GET /api/regions lista as cidades e os períodos', async () => {
  const { status, body } = await call('/api/regions');
  assert.equal(status, 200);
  assert.equal(body.cities.length, 645);
  assert.ok(body.periods[Object.keys(body.periods)[0]]);
  assert.equal(body.default, 'santos');
});

test('GET /api/region acha a cidade pelo ponto', async () => {
  assert.equal((await call(`/api/region?at=${SANTOS}`)).body.region.id, 'santos');
  assert.equal((await call('/api/region?region=campinas')).body.region.id, 'campinas');
  assert.equal((await call(`/api/region?at=${RIO}`)).status, 404);
});

test('entrada inválida volta com erro claro, sem consultar fonte externa', async () => {
  for (const [path, status, message] of [
    ['/api/region?region=atlantida', 404, /Região desconhecida/],
    ['/api/conditions?period=ontem', 400, /Período inválido/],
    ['/api/zones?period=ontem', 400, /Período inválido/],
    ['/api/geocode?q=ab', 400, /3 a 120/],
    [`/api/reverse?at=${RIO}`, 400, /fora da área/],
    ['/api/poi?x=1&y=1', 400, /fora do estado/],
    ['/api/route?from=abc', 400, /coordenadas/],
    [`/api/route?from=${SANTOS}&to=${SANTOS}&period=ontem`, 400, /Período inválido/],
    [`/api/route?from=${SANTOS}&to=${RIO}`, 400, /estado de São Paulo/],
    [`/api/route?from=${SANTOS}&to=-46.63,-23.55&mode=pedestrian&period=agora`, 400, /longe demais/],
    ['/api/nada', 404, /Rota não encontrada/],
  ]) {
    const r = await call(path);
    assert.equal(r.status, status, path);
    assert.match(r.body.error, message, path);
  }
});

test('GET /api/history responde mesmo com o banco vazio', async () => {
  const { status, body } = await call('/api/history?region=santos');
  assert.equal(status, 200);
  assert.deepEqual(body.rows, []);
});

test('relato: valida, grava, avisa pelo WebSocket e sai do mapa quando quem criou desmente', async () => {
  const device = 'aparelho-um';
  assert.equal((await call('/api/reports', { body: report })).status, 400);
  assert.equal((await call('/api/reports', { device, body: 'isto não é json' })).status, 400);
  assert.equal((await call('/api/reports', { device, body: { ...report, water: 'mar' } })).status, 400);
  assert.equal((await call('/api/reports', { device, body: 'x'.repeat(5000) })).status, 413);

  const ws = new WebSocket(`ws://localhost:${PORT}/ws?region=santos`);
  const seen = [];
  const next = (type) => new Promise((ok) => { const t = setInterval(() => { const m = seen.find((x) => x.type === type); if (m) { clearInterval(t); ok(m); } }, 10); });
  ws.on('message', (m) => seen.push(JSON.parse(m)));
  await next('hello');

  const made = await call('/api/reports', { device, body: report });
  assert.equal(made.status, 201);
  assert.equal(made.body.report.region, 'santos');
  assert.equal(made.body.report.device, undefined); // quem relatou não aparece
  assert.equal((await next('report:new')).report.id, made.body.report.id);
  assert.equal((await call('/api/history')).body.totals.reports, 1);

  assert.equal((await call('/api/reports', { device, body: report })).status, 429);
  assert.equal((await call('/api/reports/vote', { device, body: { id: 1 } })).status, 400);
  assert.equal((await call('/api/reports/vote', { device, body: { id: made.body.report.id, still: false } })).body.removed, true);
  assert.deepEqual((await next('report:expired')).ids, [made.body.report.id]);
  assert.equal((await call('/api/reports/vote', { device, body: { id: made.body.report.id, still: false } })).status, 404);
  ws.close();
});

test('envios ao mesmo tempo não furam o limite, e uma rede só não derruba relato trocando de aparelho', async () => {
  const device = 'aparelho-dois';
  const all = await Promise.all([1, 2, 3, 4].map(() => call('/api/reports', { device, body: report })));
  assert.deepEqual(all.map((r) => r.status).sort(), [201, 429, 429, 429]);
  const { id } = all.find((r) => r.status === 201).body.report;
  for (const other of ['aparelho-tres', 'aparelho-quatro', 'aparelho-cinco']) {
    const v = await call('/api/reports/vote', { device: other, body: { id, still: false } });
    assert.equal(v.body.removed, false);
    assert.equal(v.body.report.gone, 1);
  }
});

test('busca de endereço com a resposta que o aparelho pegou: ordena aqui e recusa lixo', async () => {
  const f = (name, coordinates) => ({ type: 'Feature', geometry: { type: 'Point', coordinates }, properties: { osm_type: 'N', osm_id: name.length, osm_key: 'shop', osm_value: 'mall', name, city: 'Santos' } });
  const post = (body) => call('/api/geocode?region=santos', { body });
  const { status, body } = await post({ q: 'shopping', at: SANTOS, found: [{ features: [f('Shopping Longe', [-46.63, -23.55]), f('Shopping Perto', [-46.331, -23.961]), f('Shopping do Rio', [-43.2, -22.9]), { geometry: null }] }] });
  assert.equal(status, 200);
  const titles = body.results.map((r) => r.title);
  assert.equal(titles[0], 'Shopping Perto');
  assert.ok(!titles.includes('Shopping do Rio')); // a base de empresas entra no meio
  assert.equal((await post({ q: 'shopping', found: 'x' })).status, 400);
  assert.equal((await call('/api/reverse', { body: { found: [{ features: [{ properties: { type: 'street', name: 'Rua A', district: 'Gonzaga' } }] }] } })).body.place.title, 'Rua A');
});

test('GET /api/app diz a versão publicada do app Android', async () => {
  const { status, body } = await call('/api/app');
  assert.equal(status, 200);
  assert.ok(body.release === null || (body.release.code > 1 && body.release.size > 1e6));
});

test('GET /api/alarm valida a viagem, e só o app do celular pode chamar de outra origem', async () => {
  assert.equal((await call(`/api/alarm?from=${SANTOS}&to=${RIO}`)).status, 400);
  assert.equal((await call(`/api/alarm?from=${SANTOS}&to=${SANTOS}&in=9999`)).status, 400);
  assert.equal((await call(`/api/alarm?from=${SANTOS}&to=${SANTOS}&in=60&by=1`)).status, 400); // hora de chegar no passado
  const from = async (origin, method = 'GET') => { const r = await fetch(`${BASE}/api/health`, { method, headers: { origin } }); return [r.status, r.headers.get('access-control-allow-origin')]; };
  assert.deepEqual(await from('https://localhost'), [200, 'https://localhost']);
  assert.deepEqual(await from('https://localhost', 'OPTIONS'), [204, 'https://localhost']);
  assert.deepEqual(await from('https://outro.site'), [200, null]);
});

// fica por último: gasta o limite de buscas da rede local
test('busca tem limite por rede, ao digitar (GET) e pelo aparelho (POST)', async () => {
  let last;
  for (let i = 0; i < 601 && last !== 429; i++) last = (await call('/api/geocode', { body: { q: 'a' } })).status;
  assert.equal(last, 429);
  assert.equal((await call('/api/geocode?q=avenida')).status, 429);
});
