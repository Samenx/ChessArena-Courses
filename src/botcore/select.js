/*
 * Live move selection for a bot (the spec's 13-step pipeline):
 * position → context → player history (exact + similar) → Stockfish candidates → add historical,
 * similar and tactical moves Stockfish did not list → evaluate them with searchmoves → score with
 * the player's model → severity guard → sample at the calibrated temperature → legal move.
 */
import { Chess } from 'chess.js';
import { positionContext, posKey, uciOf } from './chessFeatures.js';
import { evaluateCandidates } from './candidates.js';
import { HistoryIndex, OPENING_PLY } from './history.js';
import { choiceProbs, features, MATE_LOSS, sample, severityOf, styleFactors, weightsFromNames } from './model.js';
import { botAcpl, levelProbs, targetAcpl } from './level.js';
import { obviousIndex, obviousSet, ratingLimits, strengthFor } from './strength.js';
import { naturalness, roll, sillyMove } from './humanize.js';

/** Each candidate's severity, whether it gets mated, and how natural it looks on the board. */
function describe({ candidates, fen, moves = [] }) {
  let byUci = new Map(), color = null;
  try {
    const chess = new Chess(fen);
    color = chess.turn();
    byUci = new Map(chess.moves({ verbose: true }).map(m => [m.from + m.to + (m.promotion || ''), m]));
  } catch { /* unknown position: every move counts as natural */ }
  const moveNumber = Number(String(fen).split(' ')[5]) || 1;
  const own = moves.filter((_, i) => (moves.length - 1 - i) % 2 === 1);
  return candidates.map((c, i) => {
    const move = byUci.get(c.uci);
    return { i, drop: severityOf(c), mated: c.cp <= MATE_LOSS, natural: move && move.color === color ? naturalness(move, { moveNumber, own }) : 1 };
  });
}

/** A beginner's silly move (rated 400 or less), as a candidate index, or -1. */
export const sillyIndex = ({ candidates, rating, fen, moves, random = Math.random }) =>
  sillyMove(describe({ candidates, fen, moves }), rating, random)?.i ?? -1;

/**
 * The move the player would make. In a position the player has played themselves (their opening,
 * their habits) their own model decides. Elsewhere every candidate gets a weight from how much it gives
 * away (see level.js: the tail is calibrated so the bot's average loss per move is the player's), how natural
 * it looks, and how well it fits the player's style. Nothing is random: a free piece is not left hanging, no
 * move gives away more than the rating allows, and a bad move is only as rare as it is for that player.
 * Moves are judged by severity: a hanging piece counts as a hanging piece even when the game is already won.
 * `acpl` is the average loss per move to play at (botAcpl); `style` is one 0..1 factor per candidate.
 */
export function humanIndex({ candidates, probs, rating, acpl = null, fen, moves = [], random = Math.random, maxKind = 4, style = null, obviousMiss = null, record = null }) {
  // (the opening's history is openingIndex's: what reaches here there is out of the player's lines)
  if (maxKind >= 4 && candidates.some(c => (c.hist?.exact || 0) >= 1)) return sample(probs, random);
  const info = describe({ candidates, fen, moves });
  const items = info.map(x => ({ sev: x.drop, natural: x.natural, style: style?.[x.i] ?? 1, mated: x.mated, loss: candidates[x.i].loss }));
  const early = maxKind < 4 ? (rating < 1000 ? 20 : 12) : Infinity; // early in the game players make small slips, not blunders
  const allowed = items.map(x => x.sev <= early);
  const pool = allowed.some(Boolean) ? items.map((x, i) => (allowed[i] ? x : { ...x, mated: true })) : items;
  const obvious = obviousSet(candidates), miss = obviousMiss ?? ratingLimits(rating).obviousMiss;
  record?.({ items: pool, obvious, miss });
  const p = levelProbs(pool, { rating, acpl: acpl ?? targetAcpl(rating), obvious, miss });
  return sample(p, random);
}

/** Share of the time the bot plays a sound opening-theory move when one fits (out of the player's lines). */
const THEORY_CHANCE = 0.9;
/** Theory moves are sound: at most this severity. */
const THEORY_DROP = 5;

/**
 * Out of the player's own lines in the opening: a move into a named opening position (`openings`, keyed
 * by position like /openings.json), as players develop by known theory. Returns an index or -1.
 */
export function theoryIndex({ candidates, fen, openings, random = Math.random }) {
  if (!openings || !candidates?.length) return -1;
  let chess;
  try { chess = new Chess(fen); } catch { return -1; }
  const known = [];
  candidates.forEach((c, i) => {
    if (severityOf(c) > THEORY_DROP || c.cp <= MATE_LOSS) return;
    const move = chess.moves({ verbose: true }).find(m => m.from + m.to + (m.promotion || '') === c.uci);
    if (!move) return;
    chess.move(move);
    if (openings[posKey(chess.fen())]) known.push(i);
    chess.undo();
  });
  if (!known.length || random() >= THEORY_CHANCE) return -1;
  return known[roll(known.map(i => 1 / (1 + candidates[i].rank || 1)), random)];
}

/** A move the player played once that loses this much win chance is not repeated; a habit (2+ games) is. */
const OPENING_SLIP = 20;
/**
 * The player's setup moves are played while they stay sound: at most this much win chance given away
 * (about a pawn near equality; an engine's favourite and a player's system often differ by half that).
 */
const SETUP_DROP = 10;

/**
 * The opening (the first 15 moves each), played as the player plays it. Returns a candidate index or -1.
 * 1. A position the player has had: one of their moves there, as often as they chose each.
 * 2. A new position (the opponent left their lines): their usual early moves with this colour (their
 *    setup) and their moves in similar positions, while sound.
 */
export function openingIndex({ candidates, history, fen, moves = [], random = Math.random }) {
  if (moves.length >= OPENING_PLY || !candidates?.length) return -1;
  const live = candidates.map((c, i) => ({ c, i })).filter(({ c }) => c.cp > MATE_LOSS);
  const known = live.filter(({ c }) => (c.hist?.exact || 0) > 0 && (severityOf(c) <= OPENING_SLIP || c.hist.exact >= 2));
  if (known.length) return known[roll(known.map(({ c }) => c.hist.exact), random)].i;
  // a new position with something to take or a mate: that comes before the setup
  if (obviousIndex(candidates) >= 0) return -1;
  const side = String(fen).split(' ')[1];
  const ownSoFar = new Set(moves.filter((_, i) => (moves.length - 1 - i) % 2 === 1));
  const setup = live
    .map(x => ({ ...x, n: (history?.habit?.(side, x.c.uci, moves.length) || 0) + (x.c.hist?.similar || 0) }))
    .filter(({ c, n }) => n > 0 && severityOf(c) <= SETUP_DROP && !ownSoFar.has(c.uci));
  if (setup.length) return setup[roll(setup.map(({ c, n }) => (n * n) / (1 + severityOf(c) / 10)), random)].i;
  return -1;
}

/**
 * The player's decisions as a lookup index. `rows` are { gameId, posKey, structKey, materialKey, uci, cpLoss }
 * (all of them: validation is over by the time the bot plays). Built once per bot and kept by the caller.
 */
export const historyIndex = rows => new HistoryIndex(rows);

/**
 * Choose the bot's move. `moves` is the game so far in UCI from the standard start; `history` is a
 * historyIndex for the bot's version. Returns { uci, san, reason } or null when the game is over.
 * Pure apart from the engine: runs on the player's device.
 */
/** The least and the most search depth for a bot's move while playing. */
export const PLAY_DEPTH = 12, MAX_PLAY_DEPTH = 14;

/** The player's own average loss per move for a time class, as stored by the build: { acpl, moves } or null. */
const personalAcplFor = (model, timeClass) => model.strength?.acpl?.[timeClass] ?? model.strength?.acpl?.all ?? null;

export async function chooseMove({ engines, version, history, moves, timeClass, openings = null, random = Math.random, record = null }) {
  const chess = new Chess();
  let previous = null;
  for (const uci of moves) previous = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  if (chess.isGameOver()) return null;
  const fen = chess.fen(), ply = moves.length;
  const model = version.model;
  // `version.ratings` comes from the bot profile; newer builds also carry the player's own
  // obvious-move miss rate per time class.
  const ratings = version.ratings || model.strength?.ratings || {};
  const personal = model.strength?.obviousMiss?.[timeClass] ?? model.strength?.obviousMiss?.all ?? null;
  const strength = strengthFor(ratings, timeClass, personal);
  // Deep enough that a move it calls good is good: a shallow search makes blunders look sound.
  // Below master level, look at more moves, so its rare mistakes are moves people play.
  // In-depth and Master bots were analysed deeper and look deeper while playing, within what a phone answers quickly.
  // Weaker levels search less deep and compare more moves: cheaper, and a shallow look is what makes their mistakes the ones
  // that level makes. (Calibrated with level.js on these settings.)
  const depth = strength.rating < 1000 ? 9 : strength.rating < 1500 ? 10 : Math.min(Math.max(model.depth || PLAY_DEPTH, PLAY_DEPTH), MAX_PLAY_DEPTH);
  // Weaker players choose among more moves, so the bot's mistakes are the ones that level makes (calibrated in level.js).
  const multipv = Math.max(model.multipv || 4, strength.rating < 1000 ? 22 : strength.rating < 1500 ? 18 : strength.rating < 2200 ? 12 : 8);
  const habits = ply < OPENING_PLY && history?.topHabits
    ? history.topHabits(chess.turn(), new Set(chess.moves({ verbose: true }).map(m => m.from + m.to + (m.promotion || ''))), ply)
    : [];
  const { candidates } = await evaluateCandidates({ fen, ply, previous, engines, history, habits, depth, multipv });
  const ctx = positionContext(new Chess(fen), ply);
  const weights = weightsFromNames(model.weights);
  const temperature = model.temperatures?.[timeClass] || model.temperatures?.all || 1;
  const xs = candidates.map(c => features(c, ctx));
  const probs = choiceProbs(weights, xs, candidates, temperature, model.guard?.[ctx.phase] ?? 40, strength);
  const opening = ply < OPENING_PLY;
  const fromRepertoire = opening ? openingIndex({ candidates, history, fen, moves, random }) : -1;
  const fromSilly = fromRepertoire < 0 ? sillyIndex({ candidates, rating: strength.rating, fen, moves, random }) : -1;
  // out of the player's lines in the opening: known theory, else sound moves (an obvious capture comes first)
  const fromTheory = opening && fromRepertoire < 0 && fromSilly < 0 && !obviousSet(candidates).length ? theoryIndex({ candidates, fen, openings, random }) : -1;
  const acpl = botAcpl(strength.rating, personalAcplFor(model, timeClass));
  const style = styleFactors(weights, xs);
  const index = fromRepertoire >= 0 ? fromRepertoire : fromSilly >= 0 ? fromSilly : fromTheory >= 0 ? fromTheory
    : humanIndex({ candidates, probs, rating: strength.rating, acpl, style, obviousMiss: strength.obviousMiss, fen, moves, random, maxKind: opening ? (strength.rating < 1000 ? 2 : 1) : 4, record });
  const pick = candidates[index];
  const allowed = candidates.filter((_, i) => probs[i] > 0);
  return {
    uci: pick.uci,
    san: pick.san,
    reason: {
      sources: pick.sources,
      seen: pick.hist.exact,
      similar: pick.hist.similar,
      trap: pick.hist.trap,
      engineRank: pick.rank,
      loss: pick.loss,
      motifs: pick.facts.motifs,
      probability: Math.round(probs[index] * 100),
      candidates: allowed.length,
      obvious: obviousIndex(candidates) === index,
      rating: strength.rating,
      repertoire: fromRepertoire >= 0,
      theory: fromTheory >= 0,
    },
  };
}

/** Apply a UCI move if legal; returns the move or null. */
export function applyUci(chess, uci) {
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci || '')) return null;
  const legal = chess.moves({ verbose: true }).find(m => uciOf(m) === uci);
  return legal ? chess.move(legal) : null;
}
