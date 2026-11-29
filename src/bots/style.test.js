import test from 'node:test';
import assert from 'node:assert/strict';
import { firstMoves, resultSplit, styleLabel, styleScores } from './style.js';

const profile = {
  tendencies: { check: { ratio: 2 }, toward: { ratio: 2 }, capture: { ratio: 2 }, sacrifice: { ratio: 2 }, trade: { ratio: 0.5 } },
  tactics: [{ motif: 'fork', successful: 8, missed: 1, allowed: 1 }, { motif: 'pawn_break', successful: 50, missed: 0, allowed: 0 }],
  mistakes: { quality: { opening: { n: 40, best: 50, good: 30 }, middlegame: { n: 40, best: 40, good: 20 }, endgame: { n: 0 } } },
  strategy: { defence: { games: 5, saved: 40 } },
};

test('style scores read 50 as typical and stay inside 0–100', () => {
  const s = Object.fromEntries(styleScores(profile).map(x => [x.key, x.value]));
  assert.equal(s.attack, 90);
  assert.equal(s.risk, 90);
  assert.equal(s.tactics, 80, 'pawn breaks do not count as tactics');
  assert.equal(s.opening, 80);
  assert.equal(s.endgame, 50, 'no endgames: typical');
  assert.equal(s.defence, 40);
  assert.equal(styleLabel(styleScores(profile)), 'Aggressive attacker');
  assert.ok(styleScores({}).every(x => x.value === 50));
});

test('results and first moves are summarized for the overview', () => {
  assert.deepEqual(resultSplit([{ result: 'win' }, { result: 'win' }, { result: 'loss' }, { result: 'draw' }]), { win: 2, draw: 1, loss: 1, total: 4, winPct: 50, drawPct: 25, lossPct: 25 });
  const f = firstMoves({ white: [{ san: 'e4', share: 70, games: 7, score: 50 }], black: [{ san: 'd4', games: 4, children: [{ san: 'Nf6', share: 75, games: 3, score: 66 }] }] });
  assert.equal(f.white[0].move, '1.e4');
  assert.equal(f.black[0].against, '1.d4');
  assert.equal(f.black[0].replies[0].move, '1…Nf6');
});
