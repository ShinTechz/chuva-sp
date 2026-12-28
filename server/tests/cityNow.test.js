import test from 'node:test';
import assert from 'node:assert/strict';
import { cityNow } from '../../src/lib/cityNow.js';

const now = Date.parse('2026-12-28T18:00:00Z');
const station = (city, ibge, h1) => ({ id: city + h1, name: city, city, ibge, online: true, coords: [-46.33, -23.96], acc: { h1, h24: h1 }, lastReadingAt: '2026-12-28T17:50:00Z' });
const city = { name: 'São Vicente', center: [-46.39, -23.96] };
const cond = { hazards: [], hourly: [], gauges: { stations: [{ ibge: 1 }, { ibge: 2 }] } };
const stations = [station('SAO VICENTE', 1, 0), station('Santos', 2, 4)];

test('a frase do topo usa só os pluviômetros da cidade; o cartão inclui os vizinhos', () => {
  const s = cityNow({ city, cond, stations, at: null, now });
  assert.match(s.headline, /^Sem chuva, atualizado há 10 min/);
  assert.equal(s.online, 2);
  assert.equal(s.near.wet, 1);
});

test('rua alagada vem antes de tudo, e sem estação não inventa', () => {
  assert.equal(cityNow({ city, cond: { ...cond, hazards: [{ status: 'alagado' }] }, stations, at: null, now }).headline, '1 rua alagada (relato)');
  assert.equal(cityNow({ city, cond: null, stations: [], at: null, now }).headline, 'Chuva: sem medição');
});
