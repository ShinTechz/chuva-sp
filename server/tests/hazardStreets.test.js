import { test } from 'node:test';
import assert from 'node:assert/strict';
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

test('computeHazardStreets usa a geometria pré-gerada e ignora pontos normais', () => {
  const line = [[-46.33, -23.96], [-46.331, -23.961]];
  const baked = { a: { main: [line], around: [] }, b: { main: [line], around: [line] } };
  const fc = computeHazardStreets(null, [{ id: 'a', status: 'risk' }, { id: 'b', status: 'normal' }], baked);
  assert.equal(fc.features.length, 1);
  assert.deepEqual(fc.features[0].properties, { id: 'a', status: 'risk', main: true });
});
