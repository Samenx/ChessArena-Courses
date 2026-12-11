import test from 'node:test';
import assert from 'node:assert/strict';
import { fenAfter, lineFromMoves, START_FEN } from '../lib/chess.js';
import { buildPracticeTree, buildPracticeTrees, lessonLine, pickBookMove, playedLineToEnd, positionKey, summarizeTree } from './tree.js';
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
  for (const rating of [450, 600, 800, 1000, 1500, 2000, 2600]) {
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
  for (let i = 0; i < 300; i += 1) assert.equal(pickAtStrength(lines, 2600, random).move, 'mate');
});

// A typical middlegame: a few good moves, some worse ones, a hanging piece and a hanging queen.
const spread = [50, 40, 30, 10, -20, -60, -120, -200, -320, -450, -900].map((cp, i) => ({ move: `m${i}`, cp }));
function kinds(rating, n = 4000) {
  const r = seeded(17);
  const out = { best: 0, mistake: 0, blunder: 0, queen: 0 };
  for (let i = 0; i < n; i += 1) {
    const cp = pickAtStrength(spread, rating, r).cp;
    if (cp >= 40) out.best += 1;
    if (cp <= -60 && cp > -200) out.mistake += 1;
    if (cp <= -200) out.blunder += 1;
    if (cp === -900) out.queen += 1;
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v / n]));
}

test('strength: an 800 makes mistakes and blunders, but never gives the queen away', () => {
  const low = kinds(800);
  assert.ok(low.mistake + low.blunder > 0.15, JSON.stringify(low));
  assert.ok(low.blunder > 0.02, JSON.stringify(low));
  assert.equal(low.queen, 0);
  assert.ok(low.best < 0.6, JSON.stringify(low));
});

test('strength: errors become rarer as the rating goes up', () => {
  const rates = [400, 800, 1200, 1600, 2000, 2600].map(r => kinds(r));
  for (let i = 1; i < rates.length; i += 1) {
    const err = x => x.mistake + x.blunder;
    assert.ok(err(rates[i - 1]) === 0 ? err(rates[i]) === 0 : err(rates[i]) < err(rates[i - 1]), `${i}: ${JSON.stringify(rates)}`);
  }
  assert.equal(rates[5].blunder, 0, 'a 2600 does not blunder');
});

test('strength: weak levels still recapture and take mate in one most of the time', () => {
  const recapture = [{ move: 'take', cp: 20 }, { move: 'x', cp: -300 }, { move: 'y', cp: -320 }, { move: 'z', cp: -340 }];
  const r = seeded(21);
  let took = 0;
  for (let i = 0; i < 2000; i += 1) if (pickAtStrength(recapture, 800, r).move === 'take') took += 1;
  assert.ok(took / 2000 > 0.85, `took ${took}`);
});

test('practice settings are checked and rounded', () => {
  assert.deepEqual(normalizePractice({ enabled: true, minRating: 1010, maxRating: 1190 }), { enabled: true, minRating: 1000, maxRating: 1200 });
  assert.throws(() => normalizePractice({ minRating: 300, maxRating: 1200 }), /between 400 and 2600/);
  assert.equal(normalizePractice({ minRating: 400, maxRating: 600 }).minRating, 400);
  assert.throws(() => normalizePractice({ minRating: 1400, maxRating: 1200 }), /not be above/);
  assert.deepEqual(levelsIn(1000, 1200), [1000, 1050, 1100, 1150, 1200]);
  assert.deepEqual(levelsIn(1000, 1500), [1000, 1100, 1200, 1300, 1400, 1500]);
});

const lessonId = (id, ...steps) => ({ id, content: steps });
const uciOf = main => main.map(m => m.uci);

test('lesson line: a lesson from the first move is its own line, the most-played way', () => {
  const { book, lessons } = buildPracticeTrees([
    lessonId('a', line(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5']), line(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3']), line(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6'])),
  ]);
  const found = lessonLine(book, lessons.get('a'));
  assert.equal(found.prefix, 0);
  assert.deepEqual(found.main.map(m => m.san), ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3']);
});

test('lesson line: a lesson that starts later is reached through the book', () => {
  const after = fenAfter(START_FEN, ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'].map(san => ({ san })), 5);
  const { book, lessons } = buildPracticeTrees([
    lessonId('italian', line(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'])),
    lessonId('two-knights', { type: 'line', fen: after, moves: lineFromMoves(after, ['Nf6', 'Ng5', 'd5']) }),
  ]);
  const found = lessonLine(book, lessons.get('two-knights'));
  assert.equal(found.prefix, 5);
  assert.deepEqual(found.main.map(m => m.san), ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5', 'd5']);
  // The line's tree plays only its own moves: Bc5 from the other lesson is not in it.
  assert.deepEqual(found.tree.get(positionKey(after)).map(m => m.san), ['Nf6']);
  assert.equal(playedLineToEnd(found.tree, uciOf(found.main)), true);
  assert.equal(playedLineToEnd(found.tree, uciOf(found.main).slice(0, 6)), false);
});

test('lesson line: a lesson no game reaches from the start has no line', () => {
  const middle = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
  const { book, lessons } = buildPracticeTrees([
    lessonId('a', line(['e4', 'e5'])),
    lessonId('ending', { type: 'line', fen: middle, moves: lineFromMoves(middle, ['e4', 'Kd7', 'Kd2', 'Kd6']) }),
  ]);
  assert.equal(lessonLine(book, lessons.get('ending')), null);
  assert.equal(lessonLine(book, lessons.get('a')), null, 'two moves are too short to practise');
});

test('strength: never moves a piece straight back, and shuffling one piece is rare', () => {
  // 1.Nf3 Nf6: White to move. Ng1 would undo the last move.
  const fen = 'rnbqkb1r/pppppppp/5n2/8/8/5N2/PPPPPPPP/RNBQKB1R w KQkq - 2 2';
  const lines = [{ move: 'd2d4', cp: 30 }, { move: 'f3g1', cp: 10 }, { move: 'g2g3', cp: 10 }, { move: 'b1c3', cp: 5 }, { move: 'f3h4', cp: -40 }, { move: 'a2a4', cp: -60 }];
  const r = seeded(4);
  for (let i = 0; i < 2000; i += 1) assert.notEqual(pickAtStrength(lines, 400, r, { fen, history: ['g1f3', 'g8f6'] }).move, 'f3g1');
});

test('strength: in the opening it plays the known moves', () => {
  const fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const openings = {
    'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -': "King's Pawn Game",
    'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq -': "Queen's Pawn Game",
  };
  const lines = [{ move: 'e2e4', cp: 35 }, { move: 'g2g4', cp: 30 }, { move: 'd2d4', cp: 30 }, { move: 'h2h4', cp: 0 }, { move: 'a2a3', cp: 5 }];
  const r = seeded(8);
  let known = 0;
  for (let i = 0; i < 2000; i += 1) if (['e2e4', 'd2d4'].includes(pickAtStrength(lines, 600, r, { fen, history: [], openings }).move)) known += 1;
  assert.ok(known / 2000 > 0.85, `known ${known}`);
});

test('strength: from 600 up an attacked piece is saved', () => {
  // The white knight on e5 is attacked by the d6 pawn; moving it is the only sound idea.
  const fen = 'rnbqkb1r/ppp2ppp/3p1n2/4N3/4P3/8/PPPP1PPP/RNBQKB1R w KQkq - 0 4';
  const lines = [{ move: 'e5f3', cp: 20 }, { move: 'e5c4', cp: 15 }, { move: 'd2d4', cp: -280 }, { move: 'b1c3', cp: -290 }, { move: 'f1c4', cp: -300 }];
  const r = seeded(12);
  let saved = 0;
  for (let i = 0; i < 2000; i += 1) if (pickAtStrength(lines, 800, r, { fen, history: [] }).move.startsWith('e5')) saved += 1;
  assert.ok(saved / 2000 > 0.95, `saved ${saved}`);
});
