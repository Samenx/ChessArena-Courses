/*
 * Game review storage. The player's browser analyses the game (src/botcore/gameAnalysis.js) and sends
 * the result here once, so the review opens instantly next time and on other devices. The server only
 * checks the shape and stores it.
 */
const MATE = 100000;
const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

/** The review state the API returns to the game's player. */
export function reviewState(row) {
  if (!row || row.status !== 'done') return { status: 'none' };
  return { status: 'done', analysis: row.analysis };
}

const score = v => Number.isInteger(v) && Math.abs(v) <= MATE;

/** Checks an analysis sent by a browser for a game of `moveCount` moves. Returns the problem or null. */
export function analysisProblem(analysis, moveCount) {
  if (!analysis || typeof analysis !== 'object') return 'The analysis is missing.';
  if (!Number.isInteger(analysis.depth) || analysis.depth < 6 || analysis.depth > 30) return 'The analysis depth is not valid.';
  const { positions } = analysis;
  if (!Array.isArray(positions) || positions.length !== moveCount + 1) return 'The analysis does not match this game.';
  for (const p of positions) {
    if (!p || typeof p !== 'object' || !score(p.cp) || !Array.isArray(p.lines) || p.lines.length > 5) return 'The analysis is not valid.';
    for (const l of p.lines) {
      if (!l || !score(l.cp) || !Array.isArray(l.pv) || !l.pv.length || l.pv.length > 12 || !l.pv.every(m => UCI.test(m))) return 'The analysis is not valid.';
    }
  }
  return null;
}

/** Engines a review can be made with, weakest first. Reviews from before this were made with Lite. */
export const REVIEW_ENGINES = ['sf19-lite', 'sf19'];
const engineRank = engine => Math.max(0, REVIEW_ENGINES.indexOf(engine || 'sf19-lite'));

/** True when review `next` is stronger than `current`: a bigger engine, or the same one searching deeper. */
export function stronger(next, current) {
  if (!current) return true;
  const a = engineRank(next.engine), b = engineRank(current.engine);
  return a !== b ? a > b : next.depth > current.depth;
}

/**
 * Stores a finished analysis. An existing review is only replaced by a stronger one, so a quick review
 * never overwrites a deep one. Returns false when the stored review was kept.
 */
export async function storeAnalysis(db, gameId, analysis) {
  const engine = REVIEW_ENGINES.includes(analysis.engine) ? analysis.engine : 'sf19-lite';
  const { rows: [current] } = await db.query("SELECT analysis FROM bot_game_reviews WHERE game_id=$1 AND status='done'", [gameId]);
  if (current && !stronger({ engine, depth: analysis.depth }, current.analysis)) return false;
  await db.query(`INSERT INTO bot_game_reviews(game_id,status,progress,depth,analysis,finished_at) VALUES($1,'done',100,$2,$3::jsonb,NOW())
    ON CONFLICT (game_id) DO UPDATE SET status='done',progress=100,depth=EXCLUDED.depth,analysis=EXCLUDED.analysis,error=NULL,finished_at=NOW()`,
  [gameId, analysis.depth, JSON.stringify({ depth: analysis.depth, engine, positions: analysis.positions })]);
  return true;
}
