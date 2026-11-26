import test from 'node:test';
import assert from 'node:assert/strict';
import { categoriesOf, formatHours, normalizeCategories, normalizeHours } from './metadata.js';

test('normalizes several categories and keeps the first as the main one', () => {
  assert.deepEqual(normalizeCategories([' Tactics ', 'tactics', 'Endgames', '']), ['Tactics', 'Endgames']);
  assert.throws(() => normalizeCategories(Array.from({ length: 9 }, (_, i) => `C${i}`)), /at most 8/);
  assert.deepEqual(categoriesOf({ category: 'Openings' }), ['Openings']);
  assert.deepEqual(categoriesOf({ category: 'Openings', categories: ['Tactics', 'Openings'] }), ['Tactics', 'Openings']);
});

test('expected hours are optional and rounded to half hours', () => {
  assert.equal(normalizeHours(''), null);
  assert.equal(normalizeHours('3.3'), 3.5);
  assert.throws(() => normalizeHours(-1), /between 0 and 1000/);
  assert.equal(formatHours(0.5), '30 min');
  assert.equal(formatHours(1), '1 hour');
  assert.equal(formatHours(12.5), '12.5 hours');
  assert.equal(formatHours(null), '');
});
