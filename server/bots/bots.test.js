import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { moveFacts, phaseOf, positionContext, posKey } from './chessFeatures.js';
import { normalizeGame, playerNames, replayGame, splitPgn, timeClassOf } from './pgn.js';
import { HistoryIndex } from './history.js';
import { FEATURES, calibrateTemperature, choiceLikelihood, choiceProbs, expectedLoss, features, guardLimits, probabilities, qualify, train, winPct } from './model.js';
import { classify, validate } from './analysis.js';
import { parseInfo, scoreToCp } from './engine.js';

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
