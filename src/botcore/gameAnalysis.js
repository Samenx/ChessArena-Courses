/**
 * Game review analysis: Stockfish's view of every position of a finished game, computed on the player's
 * device. Positions are independent, so they are spread over every engine of the pool. Scores are
 * stored from White's side; src/bots/review.js turns them into move marks, accuracy and the graph.
 */
import { Chess } from 'chess.js';
import { MATE } from './uci.js';
import { applyUci } from './select.js';

export const REVIEW_DEPTH = 14;
export const REVIEW_LINES = 3;
const PV_LENGTH = 8;

/** Score of a position the game ended in, from White's side, or null when the engine is needed. */
function finalScore(chess) {
  if (chess.isCheckmate()) return chess.turn() === 'w' ? -MATE : MATE;
  if (chess.isDraw() || chess.isStalemate()) return 0;
  return null;
}

/**
 * Analyses every position of a game given in UCI moves. `onProgress(percent)` reports progress.
 * Returns { depth, engine, positions: [{ cp, lines: [{ cp, pv }] }] }, one entry per position (0 = the start).
 */
export async function analyseMoves(engines, moves, { depth = REVIEW_DEPTH, engine = 'sf19-lite', onProgress = () => {}, signal = null } = {}) {
  const chess = new Chess();
  const fens = [chess.fen()];
  const ended = [finalScore(chess)];
  for (const uci of moves) {
    if (!applyUci(chess, uci)) break;
    fens.push(chess.fen());
    ended.push(finalScore(chess));
  }
  const positions = new Array(fens.length);
  const queue = fens.map((_, i) => i);
  let done = 0;
  await Promise.all(Array.from({ length: Math.max(1, engines.size || 1) }, async () => {
    for (let i = queue.shift(); i !== undefined; i = queue.shift()) {
      if (signal?.aborted) throw new Error('The analysis was stopped.');
      if (ended[i] !== null) positions[i] = { cp: ended[i], lines: [] };
      else {
        const sign = fens[i].split(' ')[1] === 'w' ? 1 : -1;
        const lines = await engines.analyse(fens[i], { multipv: REVIEW_LINES, depth });
        const shown = lines.slice(0, REVIEW_LINES).map(line => ({ cp: line.cp * sign, pv: (line.pv || [line.move]).slice(0, PV_LENGTH) }));
        positions[i] = { cp: shown[0]?.cp ?? 0, lines: shown };
      }
      onProgress(Math.floor((++done / fens.length) * 100));
    }
  }));
  return { depth, engine, positions };
}
