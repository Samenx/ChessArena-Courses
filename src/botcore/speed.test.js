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
  assert.equal(TIERS.master.core, 200, 'Master analyses its newest 200 games in full');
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

test('Master bots: the newest 200 games in full, older ones light', async () => {
  const { markLight, TIERS: tiers } = await import('./build.js');
  const games = Array.from({ length: 300 }, (_, i) => ({ id: `g${i}`, playedAt: `2026-01-01T00:${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}Z`, split: i >= 260 ? 'test' : 'train' }));
  const fork = 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1';
  const decisions = games.flatMap(g => [
    d({ gameId: g.id, ply: 10, fen: fork, uci: 'e1e2', split: g.split }), // a quiet move
    d({ gameId: g.id, ply: 12, fen: fork, uci: 'b5c7', split: g.split }), // a knight fork
    d({ gameId: g.id, ply: 90, fen: fork, uci: 'b5c7', split: g.split }), // the same, too late to matter
  ]);
  markLight(decisions, games, tiers.master);
  const of = id => decisions.filter(x => x.gameId === id);
  assert.ok(of('g299').every(x => !x.light), 'the newest game is analysed in full');
  assert.ok(of('g100').every(x => !x.light), 'game 100 is among the newest 200');
  const old = of('g0');
  assert.ok(old.every(x => x.light), 'the oldest game is light');
  assert.deepEqual(old.map(x => Boolean(x.skipped)), [true, false, true], 'only a move that is itself a tactic, early enough, gets a check');
  assert.deepEqual(old[1].lightFacts.motifs, ['knight_fork']);
  const testGames = games.filter(g => g.split === 'test').map(g => g.id);
  assert.ok(decisions.filter(x => testGames.includes(x.gameId)).every(x => !x.light), 'every test game is analysed in full');
});

test('light positions stay out of training', () => {
  const cand = [{ uci: 'e2e4', loss: 0, winDrop: 0, rank: 1, facts: { motifs: [] }, sources: [] }];
  const r = d({ uci: 'e2e4', light: true, candidates: cand, context: {}, structKey: 's', materialKey: 'm' });
  assert.equal(designRows([r], new HistoryIndex([]), { leaveOut: false }).length, 0);
});

test('the quick check of a light position grades the played move', async () => {
  const { lightCheck } = await import('./build.js');
  const calls = [];
  const engine = { analyse: async (fen, o) => { calls.push(o); return o.searchmoves ? [{ move: 'e1e2', cp: -200, pv: ['e1e2'] }] : [{ move: 'b5c7', cp: 500, pv: ['b5c7'] }, { move: 'b5d6', cp: 50, pv: ['b5d6'] }]; } };
  const fork = 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1';
  const found = await lightCheck(engine, d({ fen: fork, uci: 'b5c7', lightFacts: { motifs: ['knight_fork'] } }), { depth: 7, multipv: 2 });
  assert.equal(found.length, 1, 'the played fork is the best move');
  assert.equal(found[0].loss, 0);
  assert.deepEqual(found[0].facts.motifs, ['knight_fork']);
  const missed = await lightCheck(engine, d({ fen: fork, uci: 'e1e2', posKey: 'other' }), { depth: 7, multipv: 2 });
  assert.equal(missed.find(c => c.uci === 'e1e2').loss, 700, 'a move outside the top two is searched on its own');
  assert.ok(calls.every(o => o.depth === 7));
});

test('Fast bots search shallower than In-depth and Master bots', async () => {
  const { BUILD_DEFAULTS } = await import('./build.js');
  assert.ok(TIERS.fast.settings.quickDepth < BUILD_DEFAULTS.quickDepth);
  assert.ok(TIERS.fast.settings.depth < BUILD_DEFAULTS.depth);
  assert.ok(TIERS.fast.settings.depth >= 6, 'the server refuses a model below depth 6');
  assert.ok(TIERS.deep.settings.depth > BUILD_DEFAULTS.depth, 'In-depth looks deeper than the defaults');
  assert.ok(TIERS.master.settings.depth > TIERS.deep.settings.depth, 'Master looks deepest');
  assert.ok(TIERS.master.settings.depth <= 22, 'the server refuses a model above depth 22');
});
