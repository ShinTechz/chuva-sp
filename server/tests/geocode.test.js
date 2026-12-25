import { test } from 'node:test';
import assert from 'node:assert/strict';
import { houseNumberOf, toPlace } from '../sources/geocode.js';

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
