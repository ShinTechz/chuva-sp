import { test } from 'node:test';
import assert from 'node:assert/strict';
import { haversine } from '../lib/geo.js';
import { around, between, cut, dense } from '../../scripts/streets.mjs';
import { streetKeys, bareName, clipLines, computeHazardStreets } from '../../src/map/hazardStreets.js';

test('streetKeys tira tipo de via e títulos, e ignora praças', () => {
  assert.deepEqual(streetKeys('Av. Gen. Francisco Glicério'), ['francisco glicerio']);
  assert.deepEqual(streetKeys('Praça da Independência'), []);
  assert.ok(bareName('Avenida General Francisco Glicério').includes('francisco glicerio'));
});

test('clipLines guarda só os trechos dentro do raio', () => {
  const h = { coords: [-46.33, -23.96] };
  const far = [-46.30, -23.96];
  const out = clipLines([[[-46.3301, -23.96], [-46.3299, -23.96], far, [-46.3302, -23.9601], [-46.3303, -23.9601]]], h, 100, []);
  assert.equal(out.length, 2);
  assert.ok(out.every((l) => l.length === 2));
});

test('computeHazardStreets pinta o trecho do ponto em qualquer status, e nada sem trecho e sem alerta', () => {
  const line = [[[-46.33, -23.96], [-46.331, -23.961]]];
  const fc = computeHazardStreets(null, [{ id: 'a', status: 'risco', line }, { id: 'b', status: 'normal', line }, { id: 'c', status: 'normal' }]);
  assert.deepEqual(fc.features.map((f) => f.properties), [{ id: 'a', status: 'risco', main: true }, { id: 'b', status: 'normal', main: true }]);
});

test('trecho citado: entre dois cruzamentos ou em volta do ponto', () => {
  const street = dense([[-46.34, -23.96], [-46.32, -23.96]]); // cerca de 2 km
  const m = (l) => haversine(l[0][0], l[0].at(-1));
  const part = cut([street], between([-46.332, -23.96], [-46.329, -23.96]));
  assert.ok(part.length === 1 && m(part) > 280 && m(part) < 420);
  assert.ok(Math.abs(m(cut([street], around([-46.33, -23.96], 150))) - 300) < 70);
});
