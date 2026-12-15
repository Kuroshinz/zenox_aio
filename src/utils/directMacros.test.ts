import assert from 'node:assert/strict';
import { test } from 'node:test';
import { directMacros } from './directMacros';

test('direct macros preserve decimal grams and explicit zeros', () => {
  assert.deepEqual(directMacros('20,2', '0', '3.5'), { p: 20.2, c: 0, f: 3.5, kcal: 112 });
  assert.equal(directMacros('0', '0', '0'), null);
  for (const raw of ['', '-', '-1', '1,2.3', '1e5', 'Infinity', '.']) {
    assert.equal(directMacros('20', raw, '0'), null);
  }
});
