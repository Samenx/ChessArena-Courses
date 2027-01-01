/**
 * What someone began on the Teach page, kept in the browser while they create an account and confirm
 * their email (which may open in another tab): that they want to teach, and the file they tried.
 */
const KEY = 'chessarena-teach';
const DAYS = 7 * 24 * 60 * 60 * 1000;

export function pendingTeach(now = Date.now()) {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    return saved && now - saved.at < DAYS ? { pgn: typeof saved.pgn === 'string' ? saved.pgn : '' } : null;
  } catch { return null; }
}
/** A file too long for the browser's storage is left out; they choose it again in the Studio. */
export function rememberTeach(pgn = '', now = Date.now()) {
  for (const text of [pgn, '']) try { localStorage.setItem(KEY, JSON.stringify({ at: now, pgn: text })); return; } catch { /* too long, or no storage */ }
}
export function forgetTeach() { try { localStorage.removeItem(KEY); } catch { /* no storage */ } }
