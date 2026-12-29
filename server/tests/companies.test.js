import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { companies, SCHEMA, useCompanies, words } from '../sources/companies.js';
import { geocode } from '../sources/geocode.js';
import { getRegion } from '../regions/index.js';

const db = new DatabaseSync(':memory:');
db.exec(SCHEMA);
[["McDonald's", 'Av. Ana Costa, 549', 'santos', -46.3336, -23.9683, 'Santos'], ["McDonald's", 'Av. Paulista, 1000', 'sao-paulo', -46.655, -23.565, 'São Paulo'], ['Padaria Açaí', 'Rua Alfa, 1', 'santos', -46.33, -23.96, 'Santos']].forEach(([name, addr, city, lon, lat, cityName], i) => {
  db.prepare('INSERT INTO places VALUES (?,?,?,?,?,?)').run(i + 1, name, addr, city, lon * 1e5, lat * 1e5);
  db.prepare('INSERT INTO names (rowid, name, area) VALUES (?,?,?)').run(i + 1, words(name).join(' '), words(`${addr} ${cityName}`).join(' '));
});
const at = [-46.33, -23.96];

test('empresas: a mais perto primeiro, sem depender de acento ou apóstrofo, e a cidade filtra', () => {
  useCompanies(db);
  assert.deepEqual(companies('mcdonalds', at).map((x) => x.subtitle), ['Av. Ana Costa, 549 · Santos', 'Av. Paulista, 1000 · São Paulo']);
  assert.equal(companies("McDonald's são paulo", at)[0].subtitle, 'Av. Paulista, 1000 · São Paulo');
  assert.equal(companies('padaria acai', at).length, 1);
  assert.deepEqual(companies('ana costa', at), []); // rua não é nome de empresa
  assert.deepEqual(companies('" OR name:*', at), []); // o texto da pessoa não vira comando
  useCompanies(null);
  assert.deepEqual(companies('mcdonalds', at), []);
});

test('busca: junta as empresas ao mapa aberto e acha o que alguém informou', async () => {
  useCompanies(db);
  const mc = { geometry: { type: 'Point', coordinates: [-46.3336, -23.9683] }, properties: { osm_type: 'N', osm_id: 1, osm_key: 'amenity', osm_value: 'fast_food', name: "McDonald's", street: 'Avenida Ana Costa', city: 'Santos' } };
  const find = (q, features = []) => geocode(getRegion('santos'), q, at, false, [{ features }]);
  const both = await find('mcdonalds', [mc]);
  assert.deepEqual(both.map((x) => x.id), ['N1', 'emp-2']); // a mesma loja das duas bases aparece uma vez
  const [abril] = await find('grupo abril');
  assert.equal(abril.title, 'Grupo Abril');
  assert.match(abril.subtitle, /Alcides Sangirardi/);
  useCompanies(null);
});
