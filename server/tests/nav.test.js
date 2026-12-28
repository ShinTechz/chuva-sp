import test from 'node:test';
import assert from 'node:assert/strict';
import { progress, snap, speech, track } from '../../src/lib/nav.js';

// 1 km para o norte e depois 1 km para o leste
const N = 1 / 111.195, E = N / Math.cos((23.96 * Math.PI) / 180);
const coords = [[-46.33, -23.97], [-46.33, -23.97 + N], [-46.33 + E, -23.97 + N]];
const route = { coords, durationS: 200, steps: [{ at: 0, type: 1, text: 'Siga ao norte' }, { at: 1, type: 10, text: 'Vire à direita na Rua B.' }, { at: 2, type: 4, text: 'Você chegou.' }] };
const cum = track(coords);

test('navegação: distância até a manobra, tempo que falta e chegada', () => {
  const at = snap(coords, cum, [-46.33, -23.97 + N * 0.7]);
  assert.ok(at.off < 1 && Math.abs(at.heading) < 1);
  const p = progress(route, cum, at.along);
  assert.equal(p.index, 1);
  assert.ok(Math.abs(p.toNext - 300) < 5 && Math.abs(p.left - 1300) < 10 && Math.abs(p.leftS - 130) < 2);
  assert.equal(progress(route, cum, 1000).index, 2); // em cima da esquina já mostra a seguinte
  assert.equal(progress(route, cum, 2000).left < 5, true);
  assert.ok(snap(coords, cum, [-46.335, -23.965], at.along).off > 400); // fora da rota
});

test('navegação: cada aviso é falado uma vez, de longe e de perto', () => {
  const said = new Set(), p = (toNext) => ({ index: 1, step: route.steps[1], toNext });
  assert.equal(speech(p(900), 10, false, said), null);
  assert.equal(speech(p(290), 10, false, said), 'Em 290 metros, vire à direita na Rua B.');
  assert.equal(speech(p(200), 10, false, said), null);
  assert.equal(speech(p(50), 10, false, said), 'Vire à direita na Rua B.');
  assert.equal(speech(p(20), 10, false, said), null);
});
