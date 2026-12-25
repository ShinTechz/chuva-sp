import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exposure, bestDeparture, whyRoute } from '../lib/departure.js';

const route = { coords: [[-46.33, -23.96], [-46.32, -23.96]], durationS: 1200 };
const grid = (rain, feels = 25) => [{ coords: [-46.33, -23.96], hours: [13, 14, 15, 16, 17].map((h, i) => ({ time: `2026-12-25T${h}:00`, precipitation: rain[i], feels })) }];

test('minutos sob chuva seguem o horário da saída', () => {
  assert.deepEqual(exposure(route, grid([5, 0, 0, 0, 0]), '2026-12-25T13:00'), { strongMin: 20, wetMin: 20, hotMin: 0 });
  assert.equal(exposure(route, grid([5, 0, 0, 0, 0]), '2026-12-25T13:50').wetMin, 10);
  assert.equal(exposure(route, grid([0, 0, 0, 0, 0]), '2026-12-27T13:00'), null);
});

test('recomenda esperar só quando melhora', () => {
  const later = bestDeparture(route, grid([5, 5, 0, 0, 0]), '2026-12-25T13:00', 'auto');
  assert.equal(later.wait, true);
  assert.equal(later.title, 'Melhor sair às 15h');
  assert.match(later.text, /20 min a menos na chuva/);
  const now = bestDeparture(route, grid([0, 0, 0, 0, 0]), '2026-12-25T13:20', 'auto');
  assert.equal(now.title, 'Pode sair às 13h20');
  assert.match(now.text, /Sem chuva no caminho/);
  assert.match(bestDeparture(route, grid([1, 1, 1, 1, 1]), '2026-12-25T13:00', 'auto').text, /não melhora/);
});

test('motivo da rota cita o que ela evita', () => {
  const hazards = [{ id: 'a', name: 'Rua A' }, { id: 'b', name: 'Rua B' }];
  assert.equal(whyRoute({ outcome: 'desvio', primary: { hazards: ['a', 'b'] }, alternative: { hazards: ['b'], extraS: 240 } }, hazards), 'Evita Rua A, por 4 min a mais.');
  assert.match(whyRoute({ outcome: 'livre' }, hazards), /mais rápida/);
  assert.equal(whyRoute({ outcome: 'sem-desvio' }, hazards), null);
});
