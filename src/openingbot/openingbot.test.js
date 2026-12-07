import test from 'node:test';
import assert from 'node:assert/strict';
import { lineFromMoves, START_FEN } from '../lib/chess.js';
import { buildPracticeTree, pickBookMove, positionKey, summarizeTree } from './tree.js';
import { levelsIn, normalizePractice, pickAtStrength } from './strength.js';

const lesson = (...steps) => ({ id: 'l', content: steps });
const line = sans => ({ type: 'line', fen: START_FEN, moves: lineFromMoves(START_FEN, sans) });

function seeded(seed = 7) {
  let s = seed;
  return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
}

test('practice tree: lines from lessons, repeats add weight', () => {
  const tree = buildPracticeTree([
    lesson(line(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'])),
    lesson(line(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']), line(['Nf3', 'Nc6', 'e4', 'e5', 'Bc4'])),
  ]);
  const start = tree.get(positionKey(START_FEN));
  assert.deepEqual(start.map(m => [m.san, m.weight]), [['e4', 2], ['Nf3', 1]]);
  assert.deepEqual(summarizeTree(tree, START_FEN).firstMoves, ['e4', 'Nf3']);
});

test('practice tree: transposed position is one key', () => {
  const tree = buildPracticeTree([lesson(line(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']), line(['Nf3', 'Nc6', 'e4', 'e5', 'Bc4']))]);
  const bc4 = [...tree.values()].flat().filter(m => m.san === 'Bc4');
  assert.equal(bc4.length, 1);
  assert.equal(bc4[0].weight, 2);
});

test('practice tree: unplayable moves stop the line, wrong exercise answers are left out', () => {
  const broken = { type: 'line', fen: START_FEN, moves: [{ san: 'e4' }, { san: 'Ke7' }, { san: 'e5' }] };
  const exercise = { type: 'exercise', exercise: { startingFen: START_FEN, root: { children: [
    { san: 'd4', accepted: true, children: [{ san: 'd5', automatic: true, children: [] }] },
    { san: 'h4', accepted: false, children: [] },
  ] } } };
  const tree = buildPracticeTree([lesson(broken, exercise)]);
  const sans = [...tree.values()].flat().map(m => m.san).sort();
  assert.deepEqual(sans, ['d4', 'd5', 'e4']);
});

test('book move choice follows the weights', () => {
  const moves = [{ uci: 'e2e4', weight: 3 }, { uci: 'd2d4', weight: 1 }];
  const random = seeded(3);
  let e4 = 0;
  for (let i = 0; i < 2000; i += 1) if (pickBookMove(moves, random).uci === 'e2e4') e4 += 1;
  assert.ok(e4 > 1350 && e4 < 1650, `e4 chosen ${e4} times`);
  assert.equal(pickBookMove([]), null);
});

test('strength: never plays a move that loses more than the rating allows', () => {
  const lines = [{ move: 'a', cp: 50 }, { move: 'b', cp: 20 }, { move: 'c', cp: -150 }, { move: 'd', cp: -900 }];
  const random = seeded(11);
  for (const rating of [800, 1000, 1500, 2000, 2600]) {
    for (let i = 0; i < 500; i += 1) assert.notEqual(pickAtStrength(lines, rating, random).move, 'd', `rating ${rating}`);
  }
});

test('strength: strong levels choose the best move more often than weak ones', () => {
  const lines = [{ move: 'a', cp: 60 }, { move: 'b', cp: 10 }, { move: 'c', cp: -40 }, { move: 'e', cp: -90 }];
  const share = rating => { const r = seeded(5); let n = 0; for (let i = 0; i < 3000; i += 1) if (pickAtStrength(lines, rating, r).move === 'a') n += 1; return n / 3000; };
  assert.ok(share(2600) > share(1000) + 0.15, `${share(2600)} vs ${share(1000)}`);
});

test('strength: an obvious mate is taken at a high level', () => {
  const lines = [{ move: 'mate', cp: 99999 }, { move: 'b', cp: 30 }, { move: 'c', cp: 0 }];
  const random = seeded(9);
  for (let i = 0; i < 300; i += 1) assert.equal(pickAtStrength(lines, 2400, random).move, 'mate');
});

test('practice settings are checked and rounded', () => {
  assert.deepEqual(normalizePractice({ enabled: true, minRating: 1010, maxRating: 1190 }), { enabled: true, minRating: 1000, maxRating: 1200 });
  assert.throws(() => normalizePractice({ minRating: 500, maxRating: 1200 }), /between 800 and 2600/);
  assert.throws(() => normalizePractice({ minRating: 1400, maxRating: 1200 }), /not be above/);
  assert.deepEqual(levelsIn(1000, 1200), [1000, 1050, 1100, 1150, 1200]);
  assert.deepEqual(levelsIn(1000, 1500), [1000, 1100, 1200, 1300, 1400, 1500]);
});
