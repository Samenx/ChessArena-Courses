/**
 * Good moments (a lesson finished, a puzzle solved, a bot beaten, a course completed), announced on
 * window so features such as the Google Play rating prompt can react without being wired to each page.
 */
export const GOOD_MOMENT = 'chessarena:good-moment';

export function goodMoment(kind) {
  try { window.dispatchEvent(new CustomEvent(GOOD_MOMENT, { detail: kind })); } catch { /* no window (tests) */ }
}

export const PLAY_PACKAGE = 'games.chessarenas.app';
const DAY = 86_400_000;
export const RATE_RULES = { minDays: 3, minMoments: 3, againAfterDays: 60 };

/**
 * Whether to ask for a Google Play rating now. `state`: { first, asked, done, moments } kept on the
 * device. Asks only after a few days of use and a few good moments, never twice within 60 days, and
 * never again once the person opened the store page.
 */
export function shouldAskRating(state = {}, now = Date.now(), rules = RATE_RULES) {
  if (state.done || !state.first) return false;
  if (now - state.first < rules.minDays * DAY) return false;
  if ((state.moments || 0) < rules.minMoments) return false;
  return !state.asked || now - state.asked >= rules.againAfterDays * DAY;
}
