import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeModels } from '../lib/models.js';

test('chance de chuva vem do ICON e o resto do best match', () => {
  const m = mergeModels({ time: ['a', 'b'], precipitation_best_match: [1, 2], precipitation_icon_seamless: [9, 9], precipitation_probability_best_match: [97, 80], precipitation_probability_icon_seamless: [22, null] });
  assert.deepEqual(m, { time: ['a', 'b'], precipitation: [1, 2], precipitation_probability: [22, 80] });
  assert.deepEqual(mergeModels({ time: ['a'], precipitation_probability: [50] }), { time: ['a'], precipitation_probability: [50] });
});
