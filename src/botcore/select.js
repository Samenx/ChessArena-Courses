/*
 * Live move selection for a bot (the spec's 13-step pipeline):
 * position → context → player history (exact + similar) → Stockfish candidates → add historical,
 * similar and tactical moves Stockfish did not list → evaluate them with searchmoves → score with
 * the player's model → severity guard → sample at the calibrated temperature → legal move.
 */
import { Chess } from 'chess.js';
import { positionContext, uciOf } from './chessFeatures.js';
import { evaluateCandidates } from './candidates.js';
import { HistoryIndex } from './history.js';
import { choiceProbs, features, MATE_LOSS, probabilities, sample, weightsFromNames } from './model.js';
import { obviousIndex, strengthFor } from './strength.js';
import { BANDS, naturalness, profileFor, roll } from './humanize.js';

/**
 * The move a player of the bot's rating would make. In a position the player has played themselves
 * (their opening, their habits) their own model decides. Elsewhere the bot makes mistakes as often as
 * players of that rating do: it rolls the kind of move (best, good, inaccuracy, mistake, blunder) and
 * picks one of that kind the player's model likes and that looks natural. An obvious move is found
 * almost always, and no move loses more than the rating allows.
 */
export function humanIndex({ candidates, probs, raw, rating, fen, moves = [], random = Math.random }) {
  if (candidates.some(c => (c.hist?.exact || 0) >= 1)) return sample(probs, random);
  const human = profileFor(rating);
  const obvious = obviousIndex(candidates);
  if (obvious >= 0 && random() >= human.obviousMiss) return obvious;
  let byUci = new Map(), color = null;
  try {
    const chess = new Chess(fen);
    color = chess.turn();
    byUci = new Map(chess.moves({ verbose: true }).map(m => [m.from + m.to + (m.promotion || ''), m]));
  } catch { /* unknown position: every move counts as natural */ }
  const moveNumber = Number(String(fen).split(' ')[5]) || 1;
  const own = moves.filter((_, i) => (moves.length - 1 - i) % 2 === 1);
  const info = candidates.map((c, i) => {
    const move = byUci.get(c.uci);
    return { i, drop: c.winDrop ?? 0, ok: c.cp > MATE_LOSS && (c.winDrop ?? 0) <= human.maxDrop, natural: move && move.color === color ? naturalness(move, { moveNumber, own }) : 1 };
  });
  for (let kind = roll(human.kinds, random); kind >= 0; kind -= 1) {
    const [lo, hi] = BANDS[kind];
    const band = info.filter(x => x.ok && (kind === 0 ? x.drop <= hi : x.drop > lo && x.drop <= hi) && x.natural >= (kind === 0 ? 0.01 : 0.3));
    if (band.length) return band[roll(band.map(x => ((raw?.[x.i] ?? 0) + 0.02) * x.natural), random)].i;
  }
  return sample(probs, random);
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
export async function chooseMove({ engines, version, history, moves, timeClass, random = Math.random }) {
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
  // Below master level, look at many moves: a player's mistakes are rarely among the engine's best few.
  const multipv = strength.rating < 2200 ? Math.max(model.multipv || 4, 20) : model.multipv;
  const { candidates } = await evaluateCandidates({ fen, ply, previous, engines, history, depth: model.depth, multipv });
  const ctx = positionContext(new Chess(fen), ply);
  const weights = weightsFromNames(model.weights);
  const temperature = model.temperatures?.[timeClass] || model.temperatures?.all || 1;
  const xs = candidates.map(c => features(c, ctx));
  const probs = choiceProbs(weights, xs, candidates, temperature, model.guard?.[ctx.phase] ?? 40, strength);
  const raw = probabilities(weights, xs, temperature);
  const index = humanIndex({ candidates, probs, raw, rating: strength.rating, fen, moves, random });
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
      motifs: pick.facts.motifs,
      probability: Math.round(probs[index] * 100),
      candidates: allowed.length,
      obvious: obviousIndex(candidates) === index,
      rating: strength.rating,
    },
  };
}

/** Apply a UCI move if legal; returns the move or null. */
export function applyUci(chess, uci) {
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci || '')) return null;
  const legal = chess.moves({ verbose: true }).find(m => uciOf(m) === uci);
  return legal ? chess.move(legal) : null;
}
