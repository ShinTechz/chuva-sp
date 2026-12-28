import test from 'node:test';
import assert from 'node:assert/strict';
import { realAlarm, testAlarm } from '../../src/lib/alarm.js';
import { tidyServer } from '../../src/lib/server.js';

const trip = { from: { coords: [-46.33, -23.96] }, to: { title: 'Trabalho', coords: [-46.63, -23.55] }, mode: 'auto', wake: '06:00', leave: '06:40', early: 10 };
const at = (h, m, day = 28) => new Date(2026, 11, day, h, m).getTime();

test('despertador: amanhã às 6h, confere às 5h47 e pode tocar às 5h50', () => {
  const a = realAlarm(trip, at(22, 0));
  assert.deepEqual([a.wakeAt, a.earlyAt, a.checkAt], [at(6, 0, 29), at(5, 50, 29), at(5, 47, 29)]);
  assert.match(a.path, /from=-46\.33,-23\.96&to=-46\.63,-23\.55&mode=auto&in=50$/);
  assert.equal(realAlarm(trip, at(5, 0)).wakeAt, at(6, 0));
  assert.equal(realAlarm({ ...trip, wake: '23:50', leave: '00:20' }, at(22, 0)).path.endsWith('in=40'), true); // vira o dia
  assert.match(realAlarm({ ...trip, leave: '05:30' }, at(22, 0)).error, /3 horas/);
});

test('teste do despertador: sempre de 1 a 59 minutos, e nunca confere no passado', () => {
  const now = at(15, 0);
  const [min, max] = [0, 0.999999].map((r) => testAlarm(trip, now, () => r));
  assert.deepEqual([min.minutes, max.minutes], [1, 59]);
  assert.deepEqual([min.earlyAt, min.checkAt, max.earlyAt], [at(15, 1), now, at(15, 59)]);
  assert.ok(min.path.endsWith('&test=1'));
});

test('endereço do PC digitado de qualquer jeito', () => {
  assert.equal(tidyServer(' 192.168.0.10 '), 'http://192.168.0.10:8787');
  assert.equal(tidyServer('http://192.168.0.10:9000/'), 'http://192.168.0.10:9000');
  assert.equal(tidyServer('https://chuva.exemplo.com'), 'https://chuva.exemplo.com');
  assert.equal(tidyServer('meu pc'), null);
  assert.equal(tidyServer('http://chuva.exemplo.com'), null); // http na internet mostraria casa e trabalho no caminho
  assert.equal(tidyServer('10.exemplo.com'), null);
});
