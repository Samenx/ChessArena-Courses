import test from 'node:test';
import assert from 'node:assert/strict';
import { dueLines, isDue, nextReview } from './review.js';

test('clean recalls space reviews out; a mistake brings the line back tomorrow', () => {
  assert.deepEqual(nextReview(0, 0), { streak: 1, days: 1 });
  assert.deepEqual(nextReview(1, 0), { streak: 2, days: 3 });
  assert.deepEqual(nextReview(2, 0), { streak: 3, days: 7 });
  assert.deepEqual(nextReview(10, 0), { streak: 11, days: 60 });
  assert.deepEqual(nextReview(5, 2), { streak: 0, days: 1 });
});

test('due lines', () => {
  const now = new Date('2026-01-10T12:00:00Z');
  assert.equal(isDue({ nextReviewAt: null }, now), true);
  assert.equal(isDue({ nextReviewAt: '2026-01-11T00:00:00Z' }, now), false);
  const folders = [{ name: 'A', lines: [
    { id: 1, nextReviewAt: '2026-01-09T00:00:00Z' },
    { id: 2, nextReviewAt: null },
    { id: 3, nextReviewAt: '2026-02-01T00:00:00Z' },
  ] }];
  assert.deepEqual(dueLines(folders, now).map(line => line.id), [2, 1]);
  assert.equal(dueLines(folders, now)[0].folderName, 'A');
});
