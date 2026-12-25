import { test } from 'node:test';
import assert from 'node:assert/strict';
import { houseNumberOf, toPlace, parseSearch } from '../../shared/photon.js';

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

test('busca descarta o que está fora da área e junta trechos da mesma rua', () => {
  const region = { name: 'Santos', bbox: [-46.42, -24.01, -46.26, -23.9] };
  const f = (id, lon, lat) => ({ geometry: { type: 'Point', coordinates: [lon, lat] }, properties: { osm_type: 'W', osm_id: id, osm_key: 'highway', type: 'street', name: 'Rua A', city: 'Santos' } });
  const r = parseSearch({ features: [f(1, -46.33, -23.96), f(2, -46.331, -23.961), f(3, 10.8, 44.9)] }, region, 'rua a');
  assert.equal(r.length, 1);
  assert.equal(r[0].id, 'W1');
});
