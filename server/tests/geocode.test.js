import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api } from '../../src/lib/api.js';
import { houseNumberOf, toPlace, rankNear, cityNamed, fromNominatim, cleanAddress, cityInAddress } from '../sources/geocode.js';

test('número da porta só quando parece endereço', () => {
  assert.equal(houseNumberOf('Rua Mato Grosso 300'), '300');
  assert.equal(houseNumberOf('Av. Ana Costa, nº 549'), '549');
  assert.equal(houseNumberOf('Rua 15 de Novembro'), null);
  assert.equal(houseNumberOf('Praiamar Shopping'), null);
});

test('lugar com nome mostra categoria e endereço; rua vai ao meio do trecho', () => {
  const mall = toPlace({ geometry: { coordinates: [-46.3093, -23.9774] }, properties: { osm_type: 'W', osm_id: 1, osm_key: 'shop', osm_value: 'mall', name: 'Praiamar Shopping', street: 'Rua Alexandre Martins', housenumber: '80', district: 'Aparecida', city: 'Santos', type: 'house' } });
  assert.equal(mall.kind, 'Shopping');
  assert.equal(mall.subtitle, 'Rua Alexandre Martins, 80 · Aparecida');
  const st = toPlace({ geometry: { coordinates: [-46.30, -23.90] }, properties: { osm_type: 'W', osm_id: 2, osm_key: 'highway', osm_value: 'tertiary', name: 'Rua Mato Grosso', type: 'street', district: 'Vila Alice', city: 'Guarujá', extent: [-46.32, -23.96, -46.30, -23.97] } }, '300');
  assert.deepEqual(st.coords, [-46.31, -23.965]);
  assert.equal(st.exact, false);
  assert.match(st.subtitle, /Guarujá/);
});

test('busca: o perto passa na frente, e longe a relevância decide', () => {
  const p = (title, lon) => ({ title, coords: [lon, -23.96] });
  assert.deepEqual(rankNear([p('Guarujá', -46.24), p('Gonzaga', -46.33)], [-46.33, -23.96]).map((x) => x.title), ['Gonzaga', 'Guarujá']);
  assert.deepEqual(rankNear([p('famosa', -46.95), p('homônima', -46.8)], [-46.33, -23.96]).map((x) => x.title), ['famosa', 'homônima']);
  assert.deepEqual(rankNear([p('Avenida Outra', -46.33), p('Avenida Paulista', -46.95)], [-46.33, -23.96], 'avenida paulista').map((x) => x.title), ['Avenida Paulista', 'Avenida Outra']);
  assert.equal(cityNamed('ribeirao preto').title, 'Ribeirão Preto');
  assert.equal(cityNamed('praia'), undefined);
});

test('resposta cortada no meio falha, não vira um objeto vazio', async (t) => {
  const body = (ok, status) => async () => ({ ok, status, json: async () => { throw new SyntaxError('cortado'); } });
  t.mock.method(globalThis, 'fetch', body(true, 200));
  await assert.rejects(api('/x'));
  const gone = new AbortController(); gone.abort();
  await assert.rejects(api('/x', { signal: gone.signal }), { name: 'AbortError' });
  t.mock.method(globalThis, 'fetch', body(false, 502));
  await assert.rejects(api('/x'), /Erro 502/);
});

test('resultado do Nominatim vira o mesmo lugar do Photon', () => {
  const p = toPlace(fromNominatim({ osm_type: 'way', osm_id: 7, lat: '-23.97', lon: '-46.33', category: 'highway', type: 'residential', name: 'Avenida Ana Costa',
    address: { road: 'Avenida Ana Costa', suburb: 'Gonzaga', city: 'Santos' }, boundingbox: ['-23.98', '-23.96', '-46.34', '-46.32'] }), null, 'Santos');
  assert.equal(p.title, 'Avenida Ana Costa');
  assert.equal(p.kind, 'Rua');
  assert.equal(p.subtitle, 'Gonzaga');
  assert.deepEqual(p.coords, [-46.33, -23.97]);
});

test('endereço colado: CEP não vira número da casa e a cidade escrita vale', () => {
  const q = cleanAddress('Av. Alcides Sangirardi - Cidade Jardim, São Paulo - SP, 05672-015');
  assert.equal(q, 'Av. Alcides Sangirardi - Cidade Jardim, São Paulo');
  assert.equal(houseNumberOf(q), null);
  assert.equal(cityInAddress(q), 'sao-paulo');
  assert.equal(houseNumberOf(cleanAddress('Rua XV de Novembro, 100 - Centro, Santos - SP, 11010-150')), '100');
  assert.equal(cityInAddress('Avenida São Paulo'), null);
});

test('endereço só com vírgulas e espaços não trava o servidor', () => {
  const t = performance.now();
  assert.equal(cleanAddress(`Rua A${' , '.repeat(38)}x`), `Rua A${' ,'.repeat(38)} x`);
  assert.equal(cleanAddress('Rua A , - / '), 'Rua A');
  assert.ok(performance.now() - t < 100);
});
