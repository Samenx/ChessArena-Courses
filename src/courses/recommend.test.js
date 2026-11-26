import test from 'node:test';
import assert from 'node:assert/strict';
import { firstPreviewLesson, recommendBooks } from './recommend.js';

const book = (id, extra) => ({ id, status: 'published', owned: false, price: 10, level: 'Beginner', category: 'Openings', lessons: [{ id: `${id}-1` }], ...extra });

test('ranks by interest and level, skipping owned, draft and empty courses', () => {
  const books = [
    book('a', { category: 'Openings', level: 'Advanced' }),
    book('b', { categories: ['Endgames', 'Tactics'], level: 'Beginner' }),
    book('c', { category: 'Tactics', owned: true }),
    book('d', { category: 'Tactics', status: 'draft' }),
    book('e', { category: 'Tactics', lessons: [] }),
  ];
  assert.deepEqual(recommendBooks(books, { level: 'Beginner', interests: ['Tactics'] }).map(b => b.id), ['b', 'a']);
});

test('a free sample lesson is preferred for newcomers', () => {
  const books = [book('x'), book('y', { lessons: [{ id: 'y1' }, { id: 'y2', isPreview: true }] })];
  assert.equal(recommendBooks(books, {})[0].id, 'y');
  assert.equal(firstPreviewLesson(books[1]).index, 1);
  assert.equal(firstPreviewLesson(books[0]), null);
});
