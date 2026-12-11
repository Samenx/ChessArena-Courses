import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { moveFacts, phaseOf, positionContext, posKey } from './chessFeatures.js';
import { normalizeGame, playerNames, replayGame, splitPgn, timeClassOf } from './pgn.js';
import { HistoryIndex } from './history.js';
import { FEATURES, calibrateTemperature, choiceLikelihood, choiceProbs, expectedLoss, features, guardLimits, probabilities, qualify, train, winPct } from './model.js';
import { classify, validate } from './build.js';
import { parseInfo, scoreToCp } from './uci.js';

const factsFor = (fen, san, prev) => { const c = new Chess(fen); const m = c.moves({ verbose: true }).find(x => x.san === san); return moveFacts(c, m, prev); };

test('detects a knight fork of king and rook', () => {
  const f = factsFor('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', 'Nc7+');
  assert.ok(f.motifs.includes('knight_fork'));
  assert.ok(f.check);
});

test('detects a pin against the king', () => {
  const f = factsFor('4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1', 'Bb5');
  assert.ok(f.motifs.includes('pin'));
});

test('detects the Greek gift and the f7 strike as sacrifices', () => {
  const greek = factsFor('r1bq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R2QK2R w KQ - 0 1', 'Bxh7+');
  assert.ok(greek.motifs.includes('greek_gift'));
  assert.ok(greek.sacrifice);
  const jerome = factsFor('r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', 'Bxf7+');
  assert.ok(jerome.motifs.includes('f7_strike'));
  assert.ok(jerome.sacrifice);
});

test('detects a discovered check', () => {
  const f = factsFor('4k3/8/8/8/4N3/8/8/4R1K1 w - - 0 1', 'Nc5+');
  assert.ok(f.motifs.includes('discovered_check'));
});

test('quiet developing move has no motifs and counts as development', () => {
  const f = factsFor(new Chess().fen(), 'Nf3');
  assert.deepEqual(f.motifs, []);
  assert.ok(f.development);
  assert.equal(f.sacrifice, false);
});

test('game stage follows material, not move number', () => {
  assert.equal(phaseOf(new Chess()), 'opening');
  assert.equal(phaseOf(new Chess('4k3/pp3ppp/8/8/8/8/PP3PPP/3RK3 w - - 0 30')), 'endgame');
  const ctx = positionContext(new Chess('4k3/8/8/8/8/8/8/QQ2K3 w - - 0 1'));
  assert.equal(ctx.materialState, 'ahead');
});

test('time classes use the Lichess bounds', () => {
  assert.equal(timeClassOf('60+0'), 'bullet');
  assert.equal(timeClassOf('180+2'), 'blitz');
  assert.equal(timeClassOf('600+0'), 'rapid');
  assert.equal(timeClassOf('1800+20'), 'classical');
  assert.equal(timeClassOf('-'), 'daily');
  assert.equal(timeClassOf('1/86400', 'daily'), 'daily');
});

const PGN = `[Event "Rated blitz game"]
[Site "https://lichess.org/abc"]
[UTCDate "2026.10.01"]
[UTCTime "10:00:00"]
[White "Sara"]
[Black "Omar"]
[Result "1-0"]
[WhiteElo "1800"]
[BlackElo "1750"]
[TimeControl "180+0"]

1. e4 { [%clk 0:03:00] } e5 { [%clk 0:03:00] } 2. Nf3 { [%clk 0:02:58] } Nc6 { [%clk 0:02:55] } 3. Bc4 { [%clk 0:02:50] } 1-0

[Event "Chess960"]
[White "Sara"]
[Black "X"]
[Result "0-1"]
[Variant "Chess960"]
[FEN "bbrnnkqr/pppppppp/8/8/8/8/PPPPPPPP/BBRNNKQR w HChc - 0 1"]
[SetUp "1"]

1. e4 0-1`;

test('PGN games are split, normalized for the player, and variants are skipped', () => {
  const games = splitPgn(PGN);
  assert.equal(games.length, 2);
  const g = normalizeGame(games[0], 'sara');
  assert.equal(g.playerColor, 'w');
  assert.equal(g.result, 'win');
  assert.equal(g.timeClass, 'blitz');
  assert.equal(g.playerRating, 1800);
  assert.equal(normalizeGame(games[1], 'sara').skip, 'variant');
  assert.equal(normalizeGame(games[0], 'nobody').skip, 'player');
  assert.equal(playerNames(PGN)[0].name, 'Sara');
});

test('replay gives the position before each move and the clock at that moment', () => {
  const moves = replayGame(splitPgn(PGN)[0]);
  assert.equal(moves.length, 5);
  assert.equal(moves[0].before, new Chess().fen());
  assert.equal(moves[2].uci, 'g1f3');
  assert.equal(moves[2].clockMs, 180000);
  assert.equal(moves[4].clockMs, 178000);
});

test('history leaves out the current game and flags repeated dubious moves as traps', () => {
  const d = (gameId, uci, cpLoss) => ({ gameId, posKey: 'P', structKey: 'S', materialKey: 'M', uci, cpLoss });
  const index = new HistoryIndex([d('g1', 'f1f7', 200), d('g2', 'f1f7', 180), d('g3', 'f1f7', 220), d('g4', 'e1g1', 0)]);
  const all = index.lookup('P', 'S#M');
  assert.equal(all.exact.total, 4);
  const without = index.lookup('P', 'S#M', 'g1');
  assert.equal(without.exact.moves.get('f1f7').n, 2);
  const h = index.featuresFor(without, 'f1f7', 'g1');
  assert.equal(h.trap, true);
  assert.equal(h.exactShare, 2 / 3);
  const once = new HistoryIndex([d('g1', 'f1f7', 200), d('g2', 'f1f7', 180)]);
  assert.equal(once.featuresFor(once.lookup('P', 'S#M', 'g1'), 'f1f7', 'g1').trap, false, 'one other game is not a pattern');
});

test('UCI info lines and mate scores are parsed for the side to move', () => {
  const info = parseInfo('info depth 12 seldepth 20 multipv 2 score cp -35 nodes 1 nps 1 time 1 pv f8e7 d2d4');
  assert.deepEqual(info, { multipv: 2, depth: 12, cp: -35, pv: ['f8e7', 'd2d4'] });
  assert.equal(scoreToCp('mate', 3), 99997);
  assert.equal(scoreToCp('mate', -2), -99998);
  assert.equal(parseInfo('info depth 5 score cp 10 lowerbound pv e2e4'), null);
});

/*
 * The core requirement: a player who keeps choosing a move Stockfish does not list must be imitated.
 * Synthetic decisions: three candidates, the engine's best (rank 1), a reasonable alternative, and a
 * "habit" outside the engine's list (rank null, 150 cp worse) that the player has played before.
 */
function syntheticDecision(playedHabit) {
  const ctx = { phase: 'opening', materialState: 'equal' };
  const base = { facts: { motifs: [] }, hist: {} };
  const cands = qualify([
    { ...base, uci: 'best', cp: 40, rank: 1, sources: ['engine_best'] },
    { ...base, uci: 'alt', cp: 20, rank: 2, sources: ['engine'] },
    { ...base, uci: 'habit', cp: -110, rank: 3, sources: ['history'], facts: { motifs: ['f7_strike'], sacrifice: true, capture: true, check: true }, hist: { exact: 5, exactShare: 0.8, trap: true } },
  ]);
  const y = playedHabit ? 2 : 0;
  return { xs: cands.map(c => features(c, ctx)), y, losses: cands.map(c => c.loss), blunders: cands.map(c => (c.winDrop >= 30 ? 1 : 0)), cands, d: { phase: 'opening', timeClass: 'blitz' } };
}

test('the model learns to prefer a habitual move Stockfish does not suggest', () => {
  const rows = [...Array(80)].map((_, i) => syntheticDecision(i % 10 !== 0)); // 90% habit
  const { weights } = train(rows, { iterations: 300 });
  const p = probabilities(weights, rows[1].xs);
  assert.ok(p[2] > p[0], `habit ${p[2].toFixed(2)} should beat engine best ${p[0].toFixed(2)}`);
  assert.ok(p[2] > 0.6);
  const v = validate(weights, () => 1, rows);
  assert.ok(v.agreement > v.engineAgreement);
  assert.equal(v.unusualMoves.count, 72);
});

test('a player who never plays the habit keeps engine-like choices', () => {
  const rows = [...Array(80)].map(() => syntheticDecision(false));
  const { weights } = train(rows, { iterations: 300 });
  const p = probabilities(weights, rows[0].xs);
  assert.ok(p[0] > p[2]);
});

test('temperature calibration picks the spread under which the player’s moves are most likely', () => {
  const rows = [...Array(60)].map((_, i) => syntheticDecision(i % 3 === 0));
  const { weights } = train(rows, { iterations: 200 });
  const t = calibrateTemperature(weights, rows);
  assert.ok(t >= 0.5 && t <= 2);
  assert.ok(choiceLikelihood(weights, rows, t) >= choiceLikelihood(weights, rows, 1) - 1e-9);
  assert.ok(choiceLikelihood(weights, rows, t) >= choiceLikelihood(weights, rows, 2) - 1e-9);
});

test('every feature has a name and win percentage is monotonic', () => {
  assert.equal(features({ loss: 0, winDrop: 0, rank: 1, facts: { motifs: [] }, hist: {} }, { phase: 'middlegame' }).length, FEATURES.length);
  assert.ok(winPct(100) > winPct(0) && winPct(0) === 50);
});

test('classification separates motifs attempted, missed and allowed', () => {
  const played = { uci: 'a', rank: 3, loss: 250, winDrop: 25, facts: { motifs: ['piece_sac'], sacrifice: true }, replyMotifs: ['knight_fork'] };
  const best = { uci: 'b', rank: 1, loss: 0, winDrop: 0, facts: { motifs: ['pin'] } };
  const tags = classify({ uci: 'a', candidates: [played, best], context: {}, phase: 'middlegame', timeClass: 'blitz', clockMs: null });
  assert.ok(tags.includes('q:mistake'));
  assert.ok(tags.includes('m:piece_sac'));
  assert.ok(tags.includes('missed:pin'));
  assert.ok(tags.includes('allowed:knight_fork'));
  assert.ok(tags.includes('mk:risky_sac'));
});

test('the bot never goes past the player’s own mistake limit unless the move is a repeated habit', () => {
  const c = (uci, cp, winDrop, exact = 0) => ({ uci, cp, winDrop, hist: { exact } });
  const xs = [[0], [0], [0]];
  const p = choiceProbs([1], xs, [c('ok', 30, 0), c('mated', -99990, 50), c('bad', -400, 30)], 1, 20);
  assert.deepEqual(p.map(x => Math.round(x * 100)), [100, 0, 0]);
  const habit = choiceProbs([1], xs, [c('ok', 30, 0), c('habit', -600, 45, 3), c('bad', -400, 30)], 1, 20);
  assert.ok(habit[1] > 0.4 && habit[2] === 0);
  const rows = [...Array(40)].map((_, i) => ({ d: { phase: 'middlegame' }, y: 0, cands: [{ winDrop: i < 39 ? 2 : 35 }] }));
  assert.equal(guardLimits(rows).middlegame, 8);
});

test('position keys ignore move counters', () => {
  assert.equal(posKey('8/8/8/8/8/8/8/K6k w - - 3 40'), posKey('8/8/8/8/8/8/8/K6k w - - 0 1'));
});

// ---- strength by rating
import { obviousIndex, obviousSet, personalObviousMiss, ratingFor, ratingLimits, ratingsFromGames, strengthFor } from './strength.js';

const cand = (san, cp, facts = {}, exact = 0) => ({ uci: san, san, cp, facts, hist: { exact } });
const withDrops = cands => qualify(cands);

test('obvious moves: mate in one, free material, the only saving move; not when the second move is close', () => {
  assert.equal(obviousIndex(withDrops([cand('Nf3', 30), cand('Qh7#', 99990), cand('Qg6', 400)])), 1);
  // taking a free queen: everything else is far behind
  assert.equal(obviousIndex(withDrops([cand('Bxd8', 900, { capture: true }), cand('Nc3', 0), cand('e4', -10)])), 0);
  assert.equal(obviousIndex(withDrops([cand('exd5', 0, { capture: true, recapture: true }), cand('Nf3', -320), cand('a3', -330)])), 0);
  // saving an attacked queen is a quiet move, so it needs the larger gap
  assert.equal(obviousIndex(withDrops([cand('Qd2', 20), cand('Nf3', -880), cand('a3', -900)])), 0);
  assert.equal(obviousIndex(withDrops([cand('Qd2', 20), cand('Nf3', -250)])), -1);
  // two ways to take a free queen: both obvious, the better one first
  assert.deepEqual(obviousSet(withDrops([cand('Bxd8', 900, { capture: true }), cand('Rxd8', 880, { capture: true }), cand('a3', 0)])), [0, 1]);
  // two good quiet moves and nothing forcing: nothing is obvious
  assert.equal(obviousIndex(withDrops([cand('Nf3', 30), cand('d4', 25), cand('a3', -200)])), -1);
  // far ahead, a recapture is still obvious: not taking back gives up a piece
  const ahead = withDrops([cand('Nxd5', 1300, { capture: true, recapture: true }), cand('Bxd5', 1290, { capture: true, recapture: true }), cand('h3', 1000), cand('a3', 990)]);
  assert.ok(ahead[2].winDrop < 5, 'win chance hardly moves');
  assert.deepEqual(obviousSet(ahead), [0, 1]);
});

test('rating limits tighten as rating rises and fall back sensibly', () => {
  const low = ratingLimits(800), mid = ratingLimits(1700), high = ratingLimits(2600);
  assert.ok(low.maxDrop > mid.maxDrop && mid.maxDrop > high.maxDrop);
  assert.ok(low.obviousMiss > mid.obviousMiss && mid.obviousMiss > high.obviousMiss);
  assert.deepEqual([mid.maxDrop, mid.obviousMiss], [12, 0.012]);
  assert.equal(ratingLimits(1600).maxDrop, 13.5);
  assert.equal(ratingLimits(400).maxDrop, 26);
  const ratings = { blitz: { latest: 1700, games: 50 }, rapid: { latest: 1850, games: 10 } };
  assert.equal(ratingFor(ratings, 'rapid'), 1850);
  assert.equal(ratingFor(ratings, 'bullet'), 1700);
  assert.equal(ratingFor({}, 'blitz'), 1500);
  assert.equal(strengthFor(ratings, 'blitz', 0.01).obviousMiss, 0.01, 'a careful player stays careful');
  assert.equal(strengthFor(ratings, 'blitz', 0.2).obviousMiss, 0.012, 'never worse than the rating');
});

test('a rated bot plays the obvious move, stays within its rating’s mistake limit, and keeps repeated habits', () => {
  const xs = [[0], [3], [3]]; // the model itself prefers the quiet moves
  // 1700: a free piece (others ~29 points behind) — past the 1700 limit, so the capture is certain
  const piece = withDrops([cand('Bxd8', 350, { capture: true }), cand('Nc3', 0), cand('e4', -10)]);
  assert.ok(choiceProbs([1], xs, piece, 1, 40)[0] < 0.1, 'without strength the model would usually miss it');
  assert.equal(choiceProbs([1], xs, piece, 1, 40, strengthFor({ blitz: { latest: 1700 } }, 'blitz'))[0], 1);
  // 800: the others (~22 points behind) are within an 800 limit, but the obvious capture still gets 92%
  const smaller = withDrops([cand('Bxd8', 250, { capture: true }), cand('Nc3', 0), cand('e4', -10)]);
  const p800 = choiceProbs([1], xs, smaller, 1, 40, strengthFor({ blitz: { latest: 800 } }, 'blitz'));
  assert.ok(Math.abs(p800[0] - 0.92) < 1e-9);
  assert.ok(Math.abs(p800.reduce((a, b) => a + b, 0) - 1) < 1e-9);
  // 1200: the same moves are past a 1200 limit, so the capture is certain
  assert.equal(choiceProbs([1], xs, smaller, 1, 40, strengthFor({ blitz: { latest: 1200 } }, 'blitz'))[0], 1);
  // a 25-point drop is past the 1700 limit even though the player's own limit is 40
  const strength = strengthFor({ blitz: { latest: 1700 } }, 'blitz');
  const close = withDrops([cand('Nf3', 50), cand('d4', 40), cand('Qh5', -230)]);
  assert.ok(choiceProbs([0], [[0], [0], [0]], close, 1, 40)[2] > 0);
  assert.equal(choiceProbs([0], [[0], [0], [0]], close, 1, 40, strength)[2], 0);
  // …unless the player repeats it in this exact position
  close[2].hist = { exact: 3 };
  assert.ok(choiceProbs([0], [[0], [0], [0]], close, 1, 40, strength)[2] > 0);
});

test('without strength, choices are unchanged', () => {
  const cands = withDrops([cand('a', 30), cand('b', 10), cand('c', -200)]);
  const xs = [[1], [0.5], [0]];
  assert.deepEqual(choiceProbs([1], xs, cands, 1, 40), choiceProbs([1], xs, cands, 1, 40, null));
});

test('personal obvious-move miss rate and ratings from games', () => {
  const free = withDrops([cand('Bxd8', 900, { capture: true }), cand('Nc3', 0)]);
  const rows = [...Array(10)].map((_, i) => ({ cands: free, y: i < 9 ? 0 : 1 }));
  assert.equal(personalObviousMiss(rows), 0.1);
  assert.equal(personalObviousMiss(rows.slice(0, 5)), null);
  const r = ratingsFromGames([{ timeClass: 'blitz', playerRating: 1600, playedAt: '2026-01-01' }, { timeClass: 'blitz', playerRating: 1700, playedAt: '2026-02-01' }, { timeClass: 'rapid' }]);
  assert.deepEqual(r, { blitz: { latest: 1700, average: 1650, games: 2 } });
});

// ---- human pace
import { MAX_THINK, thinkMs } from './think.js';

test('the bot thinks at a human pace: quicker in the opening, for obvious moves and on a low clock', () => {
  const mid = thinkMs({ timeClass: 'blitz', ply: 20, random: () => 0.5 });
  assert.ok(mid >= 700 && mid <= 2200);
  assert.ok(thinkMs({ timeClass: 'blitz', ply: 2, random: () => 0.5 }) < mid);
  assert.ok(thinkMs({ timeClass: 'blitz', ply: 20, obvious: true, random: () => 0.5 }) < mid);
  assert.ok(thinkMs({ timeClass: 'rapid', ply: 20, random: () => 0.5 }) > mid);
  assert.equal(thinkMs({ timeClass: 'blitz', ply: 20, remainingMs: 9000, random: () => 0.99 }), 300);
  assert.ok(thinkMs({ timeClass: 'classical', ply: 40, random: () => 0.999 }) <= MAX_THINK);
  assert.ok(thinkMs({ ply: 0, obvious: true, random: () => 0 }) >= 150);
});

import { openingIndex } from './select.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const counter = () => { let i = 0; return () => ((i++ * 0.618034) % 1); };

test('opening: in a position the player had, the bot plays their moves as often as they did', () => {
  const cands = withDrops([cand('d2d4', 40, {}, 0), cand('e2e4', 35, {}, 9), cand('c2c4', 30, {}, 1)]);
  const random = counter(), seen = { e2e4: 0, c2c4: 0, d2d4: 0 };
  for (let i = 0; i < 1000; i++) seen[cands[openingIndex({ candidates: cands, fen: START, moves: [], random })].uci]++;
  assert.equal(seen.d2d4, 0, 'never a move the player does not play here');
  assert.ok(seen.e2e4 > 850 && seen.c2c4 > 50, JSON.stringify(seen));
});

test('opening: a slip the player made once is not repeated, a habit is', () => {
  const once = withDrops([cand('a', 60), cand('b', -400, {}, 1)]);
  assert.equal(openingIndex({ candidates: once, fen: START, moves: [], random: () => 0.5 }), -1);
  const habit = withDrops([cand('a', 60), cand('b', -400, {}, 3)]);
  assert.equal(openingIndex({ candidates: habit, fen: START, moves: [], random: () => 0.5 }), 1);
});

test('opening: out of the player’s lines it plays their usual setup moves while they are sound', () => {
  const history = new HistoryIndex([
    { gameId: 'g1', ply: 4, posKey: 'x w KQkq -', structKey: 's', materialKey: 'm', uci: 'c1f4', cpLoss: 0 },
    { gameId: 'g2', ply: 6, posKey: 'y w KQkq -', structKey: 's', materialKey: 'm', uci: 'c1f4', cpLoss: 0 },
    { gameId: 'g1', ply: 5, posKey: 'z b KQkq -', structKey: 's', materialKey: 'm', uci: 'g8f6', cpLoss: 0 },
    { gameId: 'g3', ply: 40, posKey: 'late w - -', structKey: 's', materialKey: 'm', uci: 'h2h4', cpLoss: 0 },
  ]);
  assert.equal(history.habit('w', 'c1f4'), 2);
  assert.equal(history.habit('b', 'c1f4'), 0, 'per colour');
  assert.equal(history.habit('w', 'h2h4'), 0, 'only opening moves');
  const fen = 'rnbqkb1r/pppppppp/5n2/8/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 1 2';
  const sound = withDrops([cand('g1f3', 40), cand('c1f4', 35), cand('h2h4', -10)]);
  assert.equal(sound[openingIndex({ candidates: sound, history, fen, moves: ['d2d4', 'g8f6'], random: () => 0.3 })].uci, 'c1f4');
  // the setup move loses material here: not played
  const unsound = withDrops([cand('g1f3', 40), cand('c1f4', -250)]);
  assert.equal(openingIndex({ candidates: unsound, history, fen, moves: ['d2d4', 'g8f6'], random: () => 0.3 }), -1);
  // after move 15 the repertoire rule is over
  assert.equal(openingIndex({ candidates: sound, history, fen, moves: new Array(30).fill('e2e4'), random: () => 0.3 }), -1);
});

test('opening: a free piece in a new position comes before the setup', () => {
  const history = new HistoryIndex([{ gameId: 'g1', ply: 4, posKey: 'x w KQkq -', structKey: 's', materialKey: 'm', uci: 'c1f4', cpLoss: 0 }]);
  const cands = withDrops([cand('Bxd8', 900, { capture: true }), cand('c1f4', 0), cand('e4', -10)]);
  assert.equal(openingIndex({ candidates: cands, history, fen: START, moves: ['d2d4', 'g8f6'], random: () => 0.3 }), -1);
});

import { humanIndex, sillyIndex, theoryIndex } from './select.js';
import { blendKinds, kindOf, personalKinds, profileFor } from './humanize.js';

test('far ahead, the bot still takes back: a hanging piece is not a "best" move', () => {
  // +13 and the opponent just took a knight on d5: recapturing keeps +13, anything else drops to +10
  const fen = 'r1bqkbnr/pppp1ppp/8/3n4/8/2N5/PPPP1PPP/R1BQKBNR w KQkq - 0 5';
  const cands = withDrops([cand('c3d5', 1300, { capture: true, recapture: true }), cand('h2h3', 1000), cand('a2a3', 990), cand('g2g3', 995)]);
  const random = counter();
  for (let rating of [800, 1500, 2200]) {
    let took = 0;
    for (let i = 0; i < 400; i++) if (humanIndex({ candidates: cands, probs: [0.25, 0.25, 0.25, 0.25], raw: null, rating, fen, random }) === 0) took++;
    assert.ok(took / 400 > 0.9, `${rating}: took back ${took}/400`);
  }
});

test('the player’s own mix of moves, never more errors than their rating', () => {
  assert.equal(kindOf(0), 0); assert.equal(kindOf(1.5), 0); assert.equal(kindOf(3), 1); assert.equal(kindOf(10), 2); assert.equal(kindOf(20), 3); assert.equal(kindOf(40), 4);
  const rows = [...Array(70).fill({ phase: 'middlegame', severity: 0 }), ...Array(20).fill({ phase: 'middlegame', severity: 3 }), ...Array(10).fill({ phase: 'opening', severity: 10 })];
  const mine = personalKinds(rows);
  assert.deepEqual(mine.all, [0.7, 0.2, 0.1, 0, 0]);
  assert.ok(mine.middlegame && !mine.opening, 'a stage needs enough moves of its own');
  assert.equal(personalKinds(rows.slice(0, 50)), null);
  const table = profileFor(1500).kinds;
  // a cleaner player than the table: their own mix
  const clean = blendKinds(mine.all, table);
  assert.ok(Math.abs(clean[2] - 0.1) < 1e-9 && Math.abs(clean.reduce((a, b) => a + b) - 1) < 1e-9);
  // a player measured as error-prone: no more errors than the rating's
  const messy = blendKinds([0.2, 0.2, 0.3, 0.2, 0.1], table);
  assert.ok(Math.abs(messy[2] + messy[3] + messy[4] - (table[2] + table[3] + table[4])) < 1e-9);
  assert.equal(blendKinds(null, table), table);
});

test('out of the player’s lines, the opening follows known theory', () => {
  const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
  const after = (uci) => { const c = new Chess(fen); c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4) }); return posKey(c.fen()); };
  const openings = { [after('g1f3')]: "King's Knight Opening" };
  const cands = withDrops([cand('d2d4', 40), cand('g1f3', 35), cand('a2a3', 0)]);
  assert.equal(cands[theoryIndex({ candidates: cands, fen, openings, random: () => 0.1 })].uci, 'g1f3');
  assert.equal(theoryIndex({ candidates: cands, fen, openings: null, random: () => 0.1 }), -1);
  // unsound theory is not played
  const bad = withDrops([cand('d2d4', 300), cand('g1f3', 0)]);
  assert.equal(theoryIndex({ candidates: bad, fen, openings, random: () => 0.1 }), -1);
});

test('only beginners play silly moves: often under 250, less from 250 to 400, never above', () => {
  const fen = 'r1bqkbnr/pppp1ppp/8/3n4/8/2N5/PPPP1PPP/R1BQKBNR w KQkq - 0 5';
  const cands = withDrops([cand('c3d5', 0, { capture: true, recapture: true }), cand('h2h3', -400), cand('a2a3', -410), cand('g2g3', -99990)]);
  const rate = rating => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let silly = 0;
    for (let i = 0; i < 1000; i++) { const k = sillyIndex({ candidates: cands, rating, fen, random }); if (k >= 0) { silly++; assert.ok(k === 1 || k === 2, 'never the move that gets mated'); } }
    return silly / 1000;
  };
  for (const [rating, chance] of [[100, 0.25], [249, 0.25], [250, 0.1], [400, 0.1]]) assert.ok(Math.abs(rate(rating) - chance) < 0.04, `${rating}`);
  for (const rating of [401, 800, 2000]) assert.equal(rate(rating), 0);
});
