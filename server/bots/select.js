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
import { choiceProbs, features, sample, weightsFromNames } from './model.js';
import { obviousIndex, strengthFor } from './strength.js';

const histories = new Map();
const HISTORY_CACHE = 20;

/** The player's decisions for a version (all of them: validation is over by the time it plays). */
export async function historyFor(db, versionId) {
  if (histories.has(versionId)) return histories.get(versionId);
  const { rows } = await db.query('SELECT game_id AS "gameId",pos_key AS "posKey",struct_key AS "structKey",material_key AS "materialKey",move_uci AS uci,cp_loss AS "cpLoss" FROM bot_decisions WHERE version_id=$1', [versionId]);
  const index = new HistoryIndex(rows);
  histories.set(versionId, index);
  if (histories.size > HISTORY_CACHE) histories.delete(histories.keys().next().value);
  return index;
}

/**
 * Choose the bot's move. `moves` is the game so far in UCI from the standard start.
 * Returns { uci, san, reason } or null when the game is over.
 */
export async function chooseMove({ db, engines, version, moves, timeClass, random = Math.random }) {
  const chess = new Chess();
  let previous = null;
  for (const uci of moves) previous = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  if (chess.isGameOver()) return null;
  const fen = chess.fen(), ply = moves.length;
  const model = version.model;
  const history = await historyFor(db, version.id);
  const { candidates } = await evaluateCandidates({ fen, ply, previous, engines, db, history, depth: model.depth, multipv: model.multipv });
  const ctx = positionContext(new Chess(fen), ply);
  const weights = weightsFromNames(model.weights);
  const temperature = model.temperatures?.[timeClass] || model.temperatures?.all || 1;
  // Never below the player's rating: `version.ratings` comes from the bot profile; newer builds also
  // carry the player's own obvious-move miss rate per time class.
  const ratings = version.ratings || model.strength?.ratings || {};
  const personal = model.strength?.obviousMiss?.[timeClass] ?? model.strength?.obviousMiss?.all ?? null;
  const strength = strengthFor(ratings, timeClass, personal);
  const probs = choiceProbs(weights, candidates.map(c => features(c, ctx)), candidates, temperature, model.guard?.[ctx.phase] ?? 40, strength);
  const index = sample(probs, random);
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
