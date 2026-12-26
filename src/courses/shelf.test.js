import test from 'node:test';
import assert from 'node:assert/strict';
import { filterShelf } from './shelf.js';

const book = (id, extra) => ({ id, title: id, author: 'A', status: 'published', level: 'Beginner', categories: ['Openings'], price: 5, lessons: [1, 2], ...extra });
const books = [
  book('old', { price: 0, lessons: [1, 2, 3] }),
  book('mid', { level: 'Intermediate', categories: ['Endgames'], price: 12, lessons: [1] }),
  book('draft', { status: 'draft' }),
  book('new'),
];
const ids = filters => filterShelf(books, filters).map(b => b.id);

test('the shelf shows every published course, new books under the old ones', () => {
  assert.deepEqual(ids(), ['old', 'mid', 'new']);
  assert.deepEqual(ids({ sort: 'newest' }), ['new', 'mid', 'old']);
  assert.equal(books[0].id, 'old', 'the list it was given is not changed');
});

test('filters narrow the shelf and work together', () => {
  assert.deepEqual(ids({ category: 'Endgames' }), ['mid']);
  assert.deepEqual(ids({ level: 'Beginner', price: 'paid' }), ['new']);
  assert.deepEqual(ids({ price: 'free' }), ['old']);
  assert.deepEqual(ids({ query: ' MID ' }), ['mid']);
  assert.deepEqual(ids({ level: 'Intermediate', price: 'free' }), []);
});

test('the shelf can be sorted by price and by length', () => {
  assert.deepEqual(ids({ sort: 'cheapest' }), ['old', 'new', 'mid']);
  assert.deepEqual(ids({ sort: 'dearest' }), ['mid', 'new', 'old']);
  assert.deepEqual(ids({ sort: 'shortest' }), ['mid', 'new', 'old']);
});
