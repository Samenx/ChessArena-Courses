import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { classifyMoves, formatEval, lineToSan, MATE, moveAccuracy, summary, winChance } from './review.js';

const pos = (cp, best) => ({ cp, lines: best ? [{ cp, pv: [best] }] : [] });

test('win chance is 50 at equality, symmetric and bounded', () => {
  assert.equal(winChance(0), 50);
  assert.ok(Math.abs(winChance(300) + winChance(-300) - 100) < 1e-9);
  assert.ok(winChance(MATE) <= 100 && winChance(-MATE) >= 0);
  assert.ok(winChance(100) > 55 && winChance(100) < 62);
});

test('moves are marked by the win chance they give away, from the mover’s side', () => {
  // 1. e4 (engine's best) e5 (fine) 2. Qh5 (small slip) Nc6 3. Qxf7+?? style collapse simulated with scores.
  const moves = ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'h5f7'];
  const analysis = { positions: [pos(20, 'e2e4'), pos(25, 'e7e5'), pos(30, 'g1f3'), pos(-60, 'b8c6'), pos(-55, 'g1f3'), pos(-700)] };
  const marks = classifyMoves(analysis, moves).map(m => m.mark);
  assert.deepEqual(marks, ['best', 'best', 'inaccuracy', 'best', 'blunder']);
  const c = classifyMoves(analysis, moves);
  assert.equal(c[2].color, 'w');
  assert.ok(c[4].loss > 20);
});

test('Black’s good move is not punished for White’s score going up a little', () => {
  const analysis = { positions: [pos(20, 'e2e4'), pos(30, 'c7c5'), pos(40)] };
  const [, black] = classifyMoves(analysis, ['e2e4', 'e7e5']);
  assert.equal(black.color, 'b');
  assert.equal(black.mark, 'excellent');
});

test('opening moves found in the openings list are "book" until the game leaves it', () => {
  const after = moves => { const c = new Chess(); for (const m of moves) c.move(m); return c.fen().split(' ').slice(0, 4).join(' '); };
  const openings = { [after(['e4'])]: "King's Pawn", [after(['e4', 'e5'])]: 'Open Game' };
  const analysis = { positions: [pos(20), pos(20), pos(20), pos(20), pos(20)] };
  const marks = classifyMoves(analysis, ['e2e4', 'e7e5', 'g1f3', 'b8c6'], openings).map(m => m.mark);
  assert.deepEqual(marks.slice(0, 2), ['book', 'book']);
  assert.notEqual(marks[2], 'book');
});

test('accuracy: a perfect game is near 100, a blunder-heavy one much lower', () => {
  assert.ok(moveAccuracy(0) > 99.9);
  assert.ok(moveAccuracy(30) < 30);
  const classified = [{ color: 'w', mark: 'best', accuracy: 100 }, { color: 'w', mark: 'blunder', accuracy: 20 }, { color: 'b', mark: 'book', accuracy: 100 }];
  assert.deepEqual(summary(classified, 'w'), { accuracy: 60, inaccuracy: 0, mistake: 0, blunder: 1, best: 1 });
  assert.equal(summary(classified, 'b').accuracy, null, 'book moves do not count');
});

test('scores are written like chess sites do', () => {
  assert.equal(formatEval(114), '+1.14');
  assert.equal(formatEval(-40), '−0.40');
  assert.equal(formatEval(0), '0.00');
  assert.equal(formatEval(MATE - 3), 'M3');
  assert.equal(formatEval(-(MATE - 2)), '−M2');
  assert.equal(formatEval(-MATE), '#');
});

test('engine lines get move numbers, with "..." when they start with Black', () => {
  const c = new Chess(); c.move('e4');
  assert.deepEqual(lineToSan(c.fen(), ['e7e5', 'g1f3', 'b8c6']).map(m => `${m.prefix} ${m.san}`.trim()), ['1... e5', '2. Nf3', 'Nc6']);
  assert.deepEqual(lineToSan(new Chess().fen(), ['e2e4', 'zz99', 'e7e5']).map(m => m.san), ['e4'], 'stops at an unplayable move');
});

test('a good piece sacrifice is brilliant; an equal trade is not', async () => {
  const { isSacrifice } = await import('./review.js');
  // White plays Bxf7+: the bishop can be taken by the king, nothing defends it.
  const c = new Chess('r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 2 3');
  const move = c.move('Bxf7+');
  assert.equal(isSacrifice(c, move), true);
  // A knight takes a knight that a pawn defends: a trade, not a sacrifice.
  const t = new Chess('rnbqkb1r/pppp1ppp/5n2/4p3/4P3/2N5/PPPP1PPP/R1BQKBNR w KQkq - 2 3');
  t.move('Nd5'); t.move('Nc6');
  const trade = t.move('Nxf6+');
  assert.equal(isSacrifice(t, trade), false);
  // Classification: best move + sacrifice + still fine afterwards.
  const moves = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'c4f7'];
  const line = (cp, best, cp2 = cp - 20) => ({ cp, lines: [{ cp, pv: [best] }, { cp: cp2, pv: ['a2a3'] }] });
  const analysis = { positions: [line(20, 'e2e4'), line(20, 'e7e5'), line(20, 'g1f3'), line(20, 'b8c6'), line(20, 'f1c4'), line(20, 'f8c5'), line(60, 'c4f7'), line(60, 'e8f7')] };
  assert.equal(classifyMoves(analysis, moves).at(-1).mark, 'brilliant');
});

test('the only good move is "great"', () => {
  const analysis = { positions: [{ cp: 20, lines: [{ cp: 20, pv: ['e2e4'] }, { cp: -300, pv: ['a2a3'] }] }, { cp: 20, lines: [] }] };
  assert.equal(classifyMoves(analysis, ['e2e4'])[0].mark, 'great');
});
