import test from 'node:test';
import assert from 'node:assert/strict';
import { dayIndex, earlierDates, publicExercises, puzzleOfTheDay, rotationIndex } from './dailyPuzzle.js';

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

test('consecutive days go through every puzzle before one repeats', () => {
  for (const count of [1, 2, 3, 7, 12, 7919, 50]) {
    const start = Date.parse('2026-12-01T00:00:00Z');
    const seen = new Set(Array.from({ length: count }, (_, i) => rotationIndex(new Date(start + i * 86_400_000).toISOString().slice(0, 10), count)));
    assert.equal(seen.size, count, `pool of ${count}`);
  }
  assert.equal(rotationIndex('2026-12-01', 0), -1);
  assert.deepEqual(earlierDates('2026-03-02', 3), ['2026-03-01', '2026-02-28', '2026-02-27']);
});
