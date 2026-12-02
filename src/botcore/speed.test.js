import test from 'node:test';
import assert from 'node:assert/strict';
import { borderline, designRows, markBook, markSample, TIERS } from './build.js';
import { HistoryIndex } from './history.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
const d = (over = {}) => ({ gameId: 'g1', ply: 0, posKey: START, split: 'train', phase: 'opening', timeClass: 'blitz', forced: false, ...over });

test('known opening positions need no engine, but only early in the game', () => {
  const book = new Set([START]);
  const early = d(), late = d({ ply: 40 }), other = d({ posKey: 'x' }), forced = d({ forced: true });
  markBook([early, late, other, forced], book);
  assert.equal(early.book, true);
  assert.equal(late.book, undefined, 'a position reached late is not theory');
  assert.equal(other.book, undefined);
  assert.equal(forced.book, undefined, 'forced moves are handled on their own');
});

test('In-depth bots analyse a sample, spread over phase and time control, the same every time', () => {
  const make = () => Array.from({ length: 3000 }, (_, i) => d({ gameId: `g${i % 100}`, ply: i, phase: ['opening', 'middlegame', 'endgame'][i % 3], split: i % 5 === 0 ? 'test' : 'train' }));
  const a = make(), b = make();
  markSample(a, TIERS.deep.sample); markSample(b, TIERS.deep.sample);
  const kept = list => list.filter(x => !x.skipped);
  const train = kept(a).filter(x => x.split === 'train');
  assert.ok(Math.abs(train.length - TIERS.deep.sample.train) <= 3, `about ${TIERS.deep.sample.train} train positions, got ${train.length}`);
  assert.equal(kept(a).filter(x => x.split === 'test').length, 600);
  for (const phase of ['opening', 'middlegame', 'endgame']) assert.ok(train.filter(x => x.phase === phase).length > 450, `${phase} is represented`);
  assert.deepEqual(kept(a).map(x => x.ply), kept(b).map(x => x.ply), 'deterministic');
});

test('small builds and Master builds analyse everything', () => {
  const few = Array.from({ length: 500 }, (_, i) => d({ ply: i }));
  markSample(few, TIERS.deep.sample);
  assert.equal(few.filter(x => x.skipped).length, 0);
  assert.equal(TIERS.fast.sample, null);
  assert.equal(TIERS.master.sample, null);
  assert.equal(TIERS.master.adaptive, false);
});

test('a second, deeper look only near a quality threshold', () => {
  const c = winDrop => [{ uci: 'a', cp: 50, winDrop: 0 }, { uci: 'b', cp: 0, winDrop }];
  assert.equal(borderline(c(2), 'b'), false, 'clearly fine');
  assert.equal(borderline(c(9), 'b'), true, 'near inaccuracy');
  assert.equal(borderline(c(21), 'b'), true, 'near mistake');
  assert.equal(borderline(c(15), 'b'), false, 'clearly an inaccuracy');
  assert.equal(borderline(c(60), 'b'), false, 'clearly a blunder');
  assert.equal(borderline(c(9), 'z'), false, 'unknown move');
});

test('book, decided and unanalysed positions stay out of training', () => {
  const cand = [{ uci: 'e2e4', loss: 0, winDrop: 0, rank: 1, facts: { motifs: [] }, sources: ['engine_best'] }];
  const rows = [d({ uci: 'e2e4', candidates: cand, context: { phase: 'opening' } }), d({ uci: 'e2e4', book: true, candidates: cand, context: {} }), d({ uci: 'e2e4', decided: true, candidates: cand, context: {} }), d({ uci: 'e2e4', skipped: true, context: {} })];
  for (const r of rows) Object.assign(r, { structKey: 's', materialKey: 'm' });
  assert.equal(designRows(rows, new HistoryIndex([]), { leaveOut: false }).length, 1);
});
