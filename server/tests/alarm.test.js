import test from 'node:test';
import assert from 'node:assert/strict';
import { askPath, checkPath, planAlarm } from '../../src/lib/alarm.js';
import { wakeUp } from '../lib/wake.js';

const trip = { from: { coords: [-46.33, -23.96] }, to: { title: 'Trabalho', coords: [-46.63, -23.55] }, mode: 'auto', wake: '06:00' };
const at = (h, m, day = 28) => new Date(2026, 11, day, h, m).getTime();

test('despertador: marca a próxima vez que o relógio chega na hora', () => {
  assert.equal(planAlarm(trip, { minutes: 8 }, false, at(22, 0)).wakeAt, at(6, 0, 29));
  assert.equal(planAlarm(trip, { minutes: 8 }, false, at(5, 0)).wakeAt, at(6, 0));
  assert.equal(planAlarm(trip, { minutes: 8 }, false, at(6, 0)).wakeAt, at(6, 0, 29)); // agora mesmo é amanhã
  assert.equal(checkPath(trip), '/api/alarm?from=-46.33,-23.96&to=-46.63,-23.55&mode=auto&traffic=1');
});

test('teste do despertador: toca em 2 minutos, seja qual for a diferença da rota', () => {
  for (const extra of [0, 10]) {
    const a = planAlarm(trip, { minutes: extra }, true, at(15, 0));
    assert.deepEqual([a.ringAt, a.wakeAt], [at(15, 2), at(15, 2 + extra)]);
    assert.match(a.path, /&test=1$/);
  }
});

test('hora de chegar: desconta a rota, o tempo de se arrumar e a chuva, e volta quando ela para', () => {
  const t = { ...trip, kind: 'arrive', arrive: '08:00', prep: 45, min: 30 };
  const night = at(22, 0);
  assert.equal(askPath(t, false, night), `/api/alarm?from=-46.33,-23.96&to=-46.63,-23.55&mode=auto&by=${at(8, 0, 29)}&traffic=1&in=525`); // 06:45
  const wet = planAlarm(t, { minutes: 10, base: 30 }, false, night), dry = planAlarm(t, { minutes: 0, base: 30 }, false, night);
  assert.deepEqual([wet.ringAt, wet.wakeAt, dry.ringAt], [at(6, 35, 29), at(6, 45, 29), at(6, 45, 29)]);
  assert.match(dry.path, /&traffic=1&base=30$/);
  assert.equal(wet.by - wet.ringAt, (45 + 30 + 10) * 60_000);
  assert.equal(planAlarm(t, { minutes: null, base: 30 }, false, night).ringAt, at(6, 45, 29)); // sem previsão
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
  const soaked = { ...rain, routes: [r(60, { rain: { rainMin: 60, heavyMin: 60 } })] };
  assert.deepEqual([wakeUp(soaked).minutes, wakeUp(soaked).base], [11, 60]); // 16% mais devagar
  assert.equal(wakeUp(soaked, { mode: 'transit' }).minutes, 0); // ônibus segue a tabela
  assert.equal(wakeUp({ ...soaked, wet: false }).minutes, 0);
});

test('trânsito pior que o da hora marcada adianta; melhor, ou sem resposta da TomTom, não atrasa', () => {
  const dry = { wet: false, traffic: true, reason: 'Sem chuva.', routes: [r(50)] };
  const late = wakeUp(dry, { planned: 35 });
  assert.deepEqual([late.minutes, late.title], [15, 'Trânsito mais lento']);
  assert.match(late.text, /com o trânsito previsto/);
  assert.equal(wakeUp(dry, { planned: 60 }).minutes, 0);
  assert.equal(wakeUp({ ...dry, traffic: false }, { planned: 35 }).minutes, 0);
  const soaked = { ...dry, wet: true, traffic: false, routes: [r(60, { rain: { rainMin: 60, heavyMin: 60 } })] };
  assert.equal(wakeUp(soaked, { planned: 90 }).minutes, 11); // sem trânsito agora, a chuva ainda conta
});
