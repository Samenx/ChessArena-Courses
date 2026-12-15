import test from 'node:test';
import assert from 'node:assert/strict';
import { CLEAN, SOLVED, TRIED, cleanTimeline, clock, ghostAt, isPlayable, mergeRecord, nextOnRoad, nextRecord, openPuzzles, roadStatus, runOrder, totalPuzzles } from './core.js';
import { projectBookForViewer } from '../courses/access.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const exercise = id => ({ id, type: 'exercise', exercise: { version: 1, startingFen: START, userColor: 'w', root: { id: 'root', children: [{ id: 'm', san: 'e4', accepted: true, children: [] }] } } });
const lesson = (id, content, extra = {}) => ({ id, title: id, content, pages: [], ...extra });
const bookOf = (...chapters) => ({ id: 'b', lessons: chapters.flat(), chapterList: chapters.map((lessons, i) => ({ id: `c${i}`, title: `c${i}`, lessons })) });
const fake = n => Array.from({ length: n }, (_, i) => ({ key: `k${i}` }));
const solvedFirst = (n, s = SOLVED) => Object.fromEntries(fake(n).map(p => [p.key, { s, a: false }]));

test('a book’s puzzles: board exercises and find-the-move positions, in order, with keys that stay the same', () => {
  const book = bookOf(
    [lesson('one', [{ id: 't', type: 'text', explanation: 'Hi' }, exercise('x1'), { type: 'position', fen: START, expectedMove: 'd4' }])],
    [lesson('two', [{ id: 'q', type: 'quiz' }, { id: 'draft', type: 'draft-exercise' }, exercise('x2')])],
  );
  const puzzles = openPuzzles(book);
  assert.deepEqual(puzzles.map(p => [p.key, p.number, p.lessonIndex, p.stepIndex, p.chapterIndex]), [['x1', 1, 0, 1, 0], ['one:2', 2, 0, 2, 0], ['x2', 3, 1, 2, 1]]);
  assert.deepEqual(openPuzzles(book).map(p => p.key), puzzles.map(p => p.key));
  assert.ok(puzzles.every(isPlayable));
  assert.equal(isPlayable({ step: { type: 'exercise', exercise: { version: 1, startingFen: 'nonsense' } } }), false);
  assert.equal(totalPuzzles(book), 3);
});

test('a visitor plays the free lessons and sees only how many puzzles the rest hold', () => {
  const full = bookOf([lesson('paid', [exercise('p1'), exercise('p2')]), lesson('free', [exercise('f1')], { isPreview: true })]);
  const seen = projectBookForViewer({ ...full, owned: false });
  assert.equal(JSON.stringify(seen).includes('p1'), false);
  assert.deepEqual(openPuzzles(seen).map(p => [p.key, p.number, p.lessonIndex]), [['f1', 3, 1]]);
  assert.equal(totalPuzzles(seen), 3);
});

test('promotions come at set shares of the book, and the queen only when every puzzle is solved', () => {
  const puzzles = fake(100);
  const rank = n => roadStatus(puzzles, solvedFirst(n)).rank;
  assert.deepEqual([0, 9, 10, 34, 35, 64, 65, 99, 100].map(rank), ['pawn', 'pawn', 'knight', 'knight', 'bishop', 'bishop', 'rook', 'rook', 'queen']);
  assert.equal(roadStatus(puzzles, solvedFirst(7)).toNext, 3);
  assert.equal(roadStatus(puzzles, solvedFirst(100)).next, null);
  // tiny and empty books
  assert.equal(roadStatus(fake(1), {}).rank, 'pawn');
  assert.equal(roadStatus(fake(1), solvedFirst(1)).rank, 'queen');
  assert.equal(roadStatus([], {}).rank, 'pawn');
  // free lessons alone never finish the book
  assert.equal(roadStatus(fake(5), solvedFirst(5), 100).rank, 'pawn');
});

test('a slip sends a puzzle to second chances; a clean solve brings it back and is never lost', () => {
  const missed = nextRecord(undefined, { solved: false });
  assert.deepEqual(missed, { s: TRIED, a: true });
  const helped = nextRecord(missed, { solved: true, clean: false });
  assert.deepEqual(helped, { s: SOLVED, a: true });
  const clean = nextRecord(helped, { solved: true, clean: true });
  assert.deepEqual(clean, { s: CLEAN, a: false });
  assert.deepEqual(nextRecord(clean, { solved: false }), { s: CLEAN, a: true });
  assert.deepEqual(mergeRecord({ s: CLEAN, a: false }, { s: TRIED, a: true }), { s: CLEAN, a: true });
  assert.deepEqual(mergeRecord({ s: TRIED, a: true }, undefined), { s: TRIED, a: true });
});

test('the road goes on from where the learner is and comes back for skipped puzzles', () => {
  const puzzles = fake(4);
  assert.equal(nextOnRoad(puzzles, {}).key, 'k0');
  assert.equal(nextOnRoad(puzzles, { k2: { s: SOLVED } }, 'k1').key, 'k3');
  assert.equal(nextOnRoad(puzzles, { k1: { s: SOLVED }, k2: { s: SOLVED }, k3: { s: SOLVED } }, 'k3').key, 'k0');
  assert.equal(nextOnRoad(puzzles, solvedFirst(4), 'k3'), null);
});

test('runs use every puzzle once; three lives starts early in the book and ends late', () => {
  const puzzles = fake(100);
  for (const mode of ['three_minutes', 'three_lives']) assert.equal(new Set(runOrder(puzzles, mode).map(p => p.key)).size, 100);
  const order = runOrder(puzzles, 'three_lives').map(p => Number(p.key.slice(1)));
  assert.ok(Math.max(...order.slice(0, 10)) < 45);
  assert.ok(Math.min(...order.slice(-10)) > 55);
});

test('the ghost keeps the pace of the best run', () => {
  assert.deepEqual([0, 1000, 4999, 9000].map(ms => ghostAt([1000, 5000, 9000], ms)), [0, 1, 1, 3]);
  assert.deepEqual(cleanTimeline([1000, 5000], 2), [1000, 5000]);
  for (const bad of [[5000, 1000], [1.5, 2], 'x', [1]]) assert.equal(cleanTimeline(bad, 2), null);
  assert.deepEqual([180_000, 59_001, 900, -5].map(clock), ['3:00', '1:00', '0:01', '0:00']);
});
