import test from 'node:test';
import assert from 'node:assert/strict';
import { groupFloods } from '../../scripts/flood-roads.mjs';
import { haversine } from '../lib/geo.js';

const row = (day, more) => ({ RODOVIA: 'SP150', KM: 55.4, LATITUDE: -23.9, LONGITUDE: -46.4, DATA_INICIO: `${day}T00:00:00.000`, ...more });

test('só vira lugar que alaga o trecho com registro em dois dias diferentes', () => {
  const rows = [row('2020-01-06'), row('2020-01-06'), row('2024-03-01', { LATITUDE: -23.901 }), row('2024-03-01', { LATITUDE: -23.95, KM: 60 }), row('2024-03-02', { RODOVIA: 'SP160' })];
  const [p, ...rest] = groupFloods(rows, haversine);
  assert.equal(rest.length, 0);
  assert.equal(p.name, 'Via Anchieta (SP-150), km 55');
  assert.equal(p.detail, 'Alagou em 2 dias entre 2020 e 2024');
  assert.equal(p.evidence[0].year, 2024);
});

test('registro sem coordenada ou sem data não entra', () => {
  assert.deepEqual(groupFloods([row('2020-01-06', { LATITUDE: null }), row('2021-01-06', { LATITUDE: null }), row('2022-01-06', { DATA_INICIO: null })], haversine), []);
});
