import test from 'node:test';
import assert from 'node:assert/strict';
import { analyseMoves, MATE, reviewState } from './review.js';

// A fake engine: +30 for whoever is to move, best move "e2e4"-style placeholder, records each call.
function fakeEngines() {
  const calls = [];
  return {
    calls,
    async analyse(fen, options) {
      calls.push({ fen, options });
      return [{ move: 'a1a1', cp: 30, pv: ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8', 'm9'] }, { move: 'b1b1', cp: 10, pv: ['n1'] }];
    },
  };
}

test('scores are stored from White’s side, up to three lines each, PV cut to 8 moves', async () => {
  const engines = fakeEngines();
  const { positions, depth } = await analyseMoves(engines, ['e2e4', 'e7e5'], { depth: 9 });
  assert.equal(depth, 9);
  assert.equal(positions.length, 3, 'start plus one entry per move');
  assert.deepEqual(positions.map(p => p.cp), [30, -30, 30], 'Black to move: +30 for Black is −30 for White');
  assert.equal(positions[1].lines[1].cp, -10);
  assert.equal(positions[0].lines[0].pv.length, 8);
  assert.ok(engines.calls.every(c => c.options.multipv === 3 && c.options.depth === 9));
});

test('a checkmate position is scored without asking the engine', async () => {
  const engines = fakeEngines();
  // Fool's mate: 1. f3 e5 2. g4 Qh4#
  const { positions } = await analyseMoves(engines, ['f2f3', 'e7e5', 'g2g4', 'd8h4'], { depth: 6 });
  assert.equal(positions.at(-1).cp, -MATE, 'White is mated');
  assert.deepEqual(positions.at(-1).lines, []);
  assert.equal(engines.calls.length, 4, 'four positions before the mate needed the engine');
});

test('progress is reported up to 100', async () => {
  const seen = [];
  await analyseMoves(fakeEngines(), ['e2e4', 'e7e5', 'g1f3'], { depth: 6, onProgress: p => seen.push(p) });
  assert.equal(seen.at(-1), 100);
  assert.deepEqual(seen, [...seen].sort((a, b) => a - b));
});

test('review state hides the analysis until it is done', () => {
  assert.deepEqual(reviewState(null), { status: 'none', progress: 0 });
  assert.deepEqual(reviewState({ status: 'running', progress: 40, analysis: null }), { status: 'running', progress: 40 });
  assert.ok(reviewState({ status: 'done', progress: 100, analysis: { positions: [] } }).analysis);
});
