import test from 'node:test';
import assert from 'node:assert/strict';
import { ratingLabel, validateReview } from './reviews.js';

test('reviews need a whole-star rating and short text', () => {
  assert.deepEqual(validateReview({ rating: 5, body: '  Great  ' }), { rating: 5, body: 'Great' });
  assert.ok(validateReview({ rating: 0 }).error);
  assert.ok(validateReview({ rating: 4.5 }).error);
  assert.ok(validateReview({ rating: 3, body: 'x'.repeat(2001) }).error);
  assert.deepEqual(validateReview({ rating: '4' }), { rating: 4, body: '' });
});

test('rating label', () => {
  assert.equal(ratingLabel(4.56, 3), '4.6');
  assert.equal(ratingLabel(0, 0), '');
});
