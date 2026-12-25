import { test } from 'node:test';
import assert from 'node:assert/strict';
import { outlookHours, buildAnswer } from '../lib/outlook.js';

/** 24 horas a partir de 13h de 25/12; `f(i)` sobrescreve os valores de cada hora. */
const day = (f) => Array.from({ length: 24 }, (_, i) => ({
  time: new Date(Date.UTC(2026, 11, 25, 13 + i)).toISOString().slice(0, 16), feels: 25, precipitation: 0, probability: 0, ...f(i),
}));

test('calor extremo: diz até quando, o pico e a hora menos quente', () => {
  const a = buildAnswer(day((i) => ({ feels: i < 4 ? 45 - i : i === 17 ? 22 : 28 })));
  assert.equal(a.title, 'Calor extremo até 17h');
  assert.deepEqual(a.lines, ['Sensação de até 45° às 13h.', 'Horário menos quente: amanhã às 6h.', 'Sem chuva prevista nas próximas 24 h.']);
});

test('chuva forte passa na frente do calor', () => {
  const a = buildAnswer(day((i) => ({ feels: 34, precipitation: i >= 3 && i < 6 ? 12 : 0 })));
  assert.equal(a.tone, 'chuva');
  assert.equal(a.title, 'Chuva forte das 16h às 19h');
  assert.match(a.lines.join(' '), /Calor forte/);
});

test('sem alerta, com chance alta de chuva', () => {
  const a = buildAnswer(day((i) => ({ probability: i === 4 ? 60 : 5 })));
  assert.equal(a.tone, 'ok');
  assert.ok(a.lines.includes('Pode chover: 60% de chance às 17h.'));
});

test('virada do dia e falta de dado', () => {
  assert.equal(buildAnswer(day((i) => ({ precipitation: i < 11 ? 1 : 0 }))).title, 'Chuva fraca até meia-noite');
  assert.equal(buildAnswer([]), null);
  assert.doesNotThrow(() => buildAnswer(day(() => ({ feels: null, precipitation: null, probability: null }))));
});

test('usa o pior ponto da cidade em cada hora', () => {
  const h = (feels, precipitation) => ({ time: '2026-12-25T13:00', feels, precipitation, probability: 10 });
  const r = outlookHours({ zones: { a: { hours: [h(30, 2)] }, b: { hours: [h(33, 0)] } } }, '2026-12-25T13:20');
  assert.deepEqual(r, [{ time: '2026-12-25T13:00', feels: 33, precipitation: 2, probability: 10 }]);
});

test('depois do calor extremo, avisa até quando o calor forte continua', () => {
  const a = buildAnswer(day((i) => ({ feels: i < 1 ? 41 : i < 7 ? 38 : 25 })));
  assert.equal(a.title, 'Calor extremo até 14h');
  assert.ok(a.lines.includes('Calor forte continua até 20h.'));
});

test('calor que cobre toda a previsão não ganha hora de fim', () => {
  assert.ok(buildAnswer(day((i) => ({ feels: i < 1 ? 41 : 35 }))).lines.includes('Calor forte continua pelas próximas 24 h.'));
  assert.equal(buildAnswer(day(() => ({ feels: 35 }))).title, 'Calor forte pelas próximas 24 h');
  assert.equal(buildAnswer(day((i) => ({ feels: i < 15 ? 35 : 25 }))).title, 'Calor forte até amanhã às 4h');
});
