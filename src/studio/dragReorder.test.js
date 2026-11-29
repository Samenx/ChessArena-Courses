import test from 'node:test';
import assert from 'node:assert/strict';
import { moveItem } from './dragReorder.js';

test('moveItem moves forwards and backwards without mutating', () => {
  const list = ['a', 'b', 'c', 'd'];
  assert.deepEqual(moveItem(list, 0, 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(moveItem(list, 3, 1), ['a', 'd', 'b', 'c']);
  assert.deepEqual(moveItem(list, 1, 1), list);
  assert.deepEqual(moveItem(list, 5, 1), list);
  assert.deepEqual(list, ['a', 'b', 'c', 'd']);
});
