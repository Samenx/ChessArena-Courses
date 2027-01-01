/** The class a visitor wants to join, kept while they create an account or sign in (Google leaves the page). */
import { normalizeClassCode } from '../commerce/classes.js';

const KEY = 'chessarena-join';
const HOURS = 6 * 60 * 60 * 1000;

export function pendingJoin(now = Date.now()) {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    return saved && now - saved.at < HOURS ? normalizeClassCode(saved.code) || null : null;
  } catch { return null; }
}
export function rememberJoin(code, now = Date.now()) { try { localStorage.setItem(KEY, JSON.stringify({ code, at: now })); } catch { /* no storage */ } }
export function forgetJoin() { try { localStorage.removeItem(KEY); } catch { /* no storage */ } }
