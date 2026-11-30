/*
 * Game review: Stockfish's view of every position of a finished bot game. The bot worker runs it
 * once per game (see worker.js); the browser turns the scores into move marks, accuracy and the
 * evaluation graph (src/bots/review.js), so those rules can change without analysing again.
 */
import os from 'node:os';
import { Chess } from 'chess.js';
import { applyUci } from './select.js';

export const MATE = 100000;
const WORKER = `${os.hostname()}-${process.pid}`;
const STALE = "INTERVAL '5 minutes'";
const PV_LENGTH = 8;

export const reviewDepth = () => Math.max(6, Math.min(22, Number(process.env.BOT_REVIEW_DEPTH) || 14));

/** Score of a position the game ended in, from White's side, or null when the engine is needed. */
function finalScore(chess) {
  if (chess.isCheckmate()) return chess.turn() === 'w' ? -MATE : MATE;
  if (chess.isDraw() || chess.isStalemate()) return 0;
  return null;
}

/**
 * Analyses every position of a game. `engines.analyse(fen, { multipv, depth })` returns lines for
 * the side to move ([{ move, cp, pv }], best first); stored scores are flipped to White's side.
 * `onProgress(percent)` is called as it goes (the worker uses it as its heartbeat).
 */
export async function analyseMoves(engines, moves, { depth = reviewDepth(), onProgress = async () => {} } = {}) {
  const chess = new Chess();
  const fens = [chess.fen()];
  const ended = [finalScore(chess)];
  for (const uci of moves) {
    if (!applyUci(chess, uci)) break;
    fens.push(chess.fen());
    ended.push(finalScore(chess));
  }
  const positions = [];
  let reported = -1;
  for (let i = 0; i < fens.length; i++) {
    if (ended[i] !== null) positions.push({ cp: ended[i], lines: [] });
    else {
      const sign = fens[i].split(' ')[1] === 'w' ? 1 : -1;
      const lines = await engines.analyse(fens[i], { multipv: 3, depth });
      const shown = lines.slice(0, 3).map(line => ({ cp: line.cp * sign, pv: (line.pv || [line.move]).slice(0, PV_LENGTH) }));
      positions.push({ cp: shown[0]?.cp ?? 0, lines: shown });
    }
    const percent = Math.floor(((i + 1) / fens.length) * 100);
    if (percent >= reported + 5 || i === fens.length - 1) { reported = percent; await onProgress(percent); }
  }
  return { depth, positions };
}

/** Claims the oldest waiting review (or one whose worker stopped sending heartbeats). */
export async function claimReview(db) {
  const { rows } = await db.query(`UPDATE bot_game_reviews SET status='running',attempts=attempts+1,locked_by=$1,heartbeat_at=NOW(),progress=0
    WHERE game_id=(SELECT game_id FROM bot_game_reviews WHERE (status='queued' OR (status='running' AND heartbeat_at < NOW()-${STALE})) AND attempts < 3
                   ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *`, [WORKER]);
  return rows[0] || null;
}

/** Runs one claimed review and stores the result (or the failure). */
export async function runReview(db, engines, review, log = console.log) {
  try {
    const { rows: [game] } = await db.query('SELECT moves FROM bot_games WHERE id=$1', [review.game_id]);
    if (!game) { await db.query('DELETE FROM bot_game_reviews WHERE game_id=$1', [review.game_id]); return; }
    const depth = reviewDepth();
    const analysis = await analyseMoves(engines, game.moves, {
      depth,
      onProgress: percent => db.query('UPDATE bot_game_reviews SET progress=$2,heartbeat_at=NOW() WHERE game_id=$1', [review.game_id, percent]),
    });
    await db.query("UPDATE bot_game_reviews SET status='done',progress=100,depth=$2,analysis=$3::jsonb,error=NULL,finished_at=NOW() WHERE game_id=$1", [review.game_id, depth, JSON.stringify(analysis)]);
    log(`[review ${review.game_id}] done (${analysis.positions.length} positions, depth ${depth})`);
  } catch (error) {
    const message = String(error.message || error).slice(0, 500);
    await db.query("UPDATE bot_game_reviews SET status='failed',error=$2,finished_at=NOW() WHERE game_id=$1", [review.game_id, message]).catch(() => {});
    log(`[review ${review.game_id}] failed: ${message}`);
  }
}

/** The review state the API returns to the game's player. */
export function reviewState(row) {
  if (!row) return { status: 'none', progress: 0 };
  return { status: row.status, progress: row.progress, ...(row.status === 'done' ? { analysis: row.analysis } : {}) };
}
