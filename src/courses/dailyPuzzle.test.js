import test from 'node:test';
import assert from 'node:assert/strict';
import { dayIndex, publicExercises, puzzleOfTheDay } from './dailyPuzzle.js';

const exercise = id => ({ id, type: 'exercise', exercise: { version: 1, userColor: 'w', root: { id: 'root', children: [{ id: 'm', san: 'e4', accepted: true, children: [] }] } } });
const books = [
  { id: 'free', status: 'published', price: 0, lessons: [{ id: 'l1', content: [exercise('a'), exercise('b')] }] },
  { id: 'paid', status: 'published', price: 10, lessons: [{ id: 'l2', isPreview: true, content: [exercise('c')] }, { id: 'l3', content: [exercise('secret')] }] },
  { id: 'draft', status: 'draft', price: 0, lessons: [{ id: 'l4', content: [exercise('d')] }] },
];

test('only free courses and free sample lessons are used', () => {
  assert.deepEqual(publicExercises(books).map(item => item.step.id).sort(), ['a', 'b', 'c']);
});

test('the same date gives the same puzzle; dates spread across puzzles', () => {
  assert.equal(puzzleOfTheDay(books, '2026-12-01').step.id, puzzleOfTheDay(books, '2026-12-01').step.id);
  const seen = new Set(Array.from({ length: 30 }, (_, i) => dayIndex(`2026-12-${String(i + 1).padStart(2, '0')}`, 3)));
  assert.equal(seen.size, 3);
  assert.equal(puzzleOfTheDay([], '2026-12-01'), null);
});
