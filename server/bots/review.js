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

/** Stores a finished analysis (replacing an older one). */
export async function storeAnalysis(db, gameId, analysis) {
  await db.query(`INSERT INTO bot_game_reviews(game_id,status,progress,depth,analysis,finished_at) VALUES($1,'done',100,$2,$3::jsonb,NOW())
    ON CONFLICT (game_id) DO UPDATE SET status='done',progress=100,depth=EXCLUDED.depth,analysis=EXCLUDED.analysis,error=NULL,finished_at=NOW()`,
  [gameId, analysis.depth, JSON.stringify({ depth: analysis.depth, positions: analysis.positions })]);
}
