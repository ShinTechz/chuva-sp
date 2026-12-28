import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPath, planAlarm } from '../../src/lib/alarm.js';
import { wakeUp } from '../lib/wake.js';

const trip = { from: { coords: [-46.33, -23.96] }, to: { title: 'Trabalho', coords: [-46.63, -23.55] }, mode: 'auto', wake: '06:00' };
const at = (h, m, day = 28) => new Date(2026, 11, day, h, m).getTime();

test('despertador: marca a próxima vez que o relógio chega na hora', () => {
  assert.equal(planAlarm(trip, 8, false, at(22, 0)).wakeAt, at(6, 0, 29));
  assert.equal(planAlarm(trip, 8, false, at(5, 0)).wakeAt, at(6, 0));
  assert.equal(planAlarm(trip, 8, false, at(6, 0)).wakeAt, at(6, 0, 29)); // agora mesmo é amanhã
  assert.equal(checkPath(trip), '/api/alarm?from=-46.33,-23.96&to=-46.63,-23.55&mode=auto');
});

test('teste do despertador: toca em 2 minutos, seja qual for a diferença da rota', () => {
  for (const extra of [0, 10]) {
    const a = planAlarm(trip, extra, true, at(15, 0));
    assert.deepEqual([a.ringAt, a.wakeAt], [at(15, 2), at(15, 2 + extra)]);
    assert.match(a.path, /&test=1$/);
  }
});

const r = (min, more) => ({ durationS: min * 60, hazards: [], via: 'Avenida A', ...more });
test('adianta exatamente a diferença entre a melhor rota com chuva e a mais rápida', () => {
  const rain = { wet: true, reason: 'Chuva.', routes: [r(30), r(20)] };
  assert.equal(wakeUp(rain).minutes, 10);
  assert.equal(wakeUp({ ...rain, routes: [r(20), r(25)] }).minutes, 0); // choveu, mas a mais rápida continua a melhor
  assert.equal(wakeUp({ ...rain, wet: false }).minutes, 0);
  assert.equal(wakeUp({ ...rain, wet: false, routes: [r(30), r(20, { hazards: ['x'] })] }).minutes, 10); // rua alagada na mais rápida
  assert.equal(wakeUp({ ...rain, wet: null }).minutes, null); // sem previsão, o celular decide
  assert.equal(wakeUp({ ...rain, routes: [r(200), r(20)] }).minutes, 60);
});
