/*
 * Playing strength by rating. A bot should never play below the level of the player it imitates:
 * a 1700 player almost always takes a free queen, recaptures, and plays mate in one, and their
 * worst moves are smaller than a beginner's. These limits sit on top of the player's personal
 * model; repeated habits in the exact position (their traps) stay allowed.
 */
import { severityOf } from './model.js';

/** [rating, largest win-chance drop allowed (percentage points), chance of missing an obvious move]. */
const TABLE = [
  [800, 26, 0.08],
  [1200, 20, 0.04],
  [1500, 15, 0.02],
  [1700, 12, 0.012],
  [2000, 9, 0.005],
  [2300, 6, 0.002],
  [2600, 4, 0.001],
];
export const DEFAULT_RATING = 1500;

/** Limits for a rating, interpolated linearly between table rows and clamped at both ends. */
export function ratingLimits(rating) {
  const r = Number(rating) || DEFAULT_RATING;
  if (r <= TABLE[0][0]) return { rating: r, maxDrop: TABLE[0][1], obviousMiss: TABLE[0][2] };
  const last = TABLE[TABLE.length - 1];
  if (r >= last[0]) return { rating: r, maxDrop: last[1], obviousMiss: last[2] };
  const i = TABLE.findIndex(row => row[0] > r);
  const [r0, d0, m0] = TABLE[i - 1], [r1, d1, m1] = TABLE[i];
  const t = (r - r0) / (r1 - r0);
  return { rating: r, maxDrop: Math.round((d0 + (d1 - d0) * t) * 10) / 10, obviousMiss: Math.round((m0 + (m1 - m0) * t) * 10000) / 10000 };
}

/**
 * The player's rating for a time class: the latest rating in that class, else the class with the
 * most rated games, else DEFAULT_RATING (for example a PGN upload without Elo headers).
 * `ratings` is { [timeClass]: { latest, average, games } } as stored in the bot profile summary.
 */
export function ratingFor(ratings, timeClass) {
  const own = ratings?.[timeClass];
  if (own?.latest || own?.average) return Number(own.latest || own.average);
  const best = Object.values(ratings || {}).filter(r => r?.latest || r?.average).sort((a, b) => (b.games || 0) - (a.games || 0))[0];
  return best ? Number(best.latest || best.average) : DEFAULT_RATING;
}

/**
 * Strength used while choosing a move: the rating limits, with the player's own measured
 * obvious-move miss rate when it is lower (a careful player stays careful).
 */
export function strengthFor(ratings, timeClass, personalMiss = null) {
  const limits = ratingLimits(ratingFor(ratings, timeClass));
  const obviousMiss = Number.isFinite(personalMiss) ? Math.min(limits.obviousMiss, personalMiss) : limits.obviousMiss;
  return { ...limits, obviousMiss };
}

/**
 * The moves any player of a decent level would find, or [] when the position has none. The obvious
 * moves are the one to three sound ones (within 5 points of the best) when every other move is far
 * worse: 20+ points behind with something forcing among them (a capture, a recapture, a check, a
 * promotion: two ways to take back are both obvious), or 35+ behind whatever they are (the only move
 * that saves the position). Mate in one is always obvious. Points are severity (see model.js), so a
 * hanging piece is as obvious when far ahead as in a level game.
 */
export function obviousSet(cands) {
  if (!cands?.length) return [];
  let best = 0;
  for (let i = 1; i < cands.length; i++) if (cands[i].cp > cands[best].cp) best = i;
  if (String(cands[best].san || '').endsWith('#')) return [best];
  if (cands.length < 2) return [];
  const sev = cands.map(c => relative(c, cands[best]));
  const sound = sev.map((x, i) => (x <= 5 ? i : -1)).filter(i => i >= 0);
  if (sound.length > 3 || sound.length === cands.length) return [];
  const gap = Math.min(...sev.filter((x, i) => !sound.includes(i)));
  if (gap >= 35) return sound;
  const forcing = i => { const f = cands[i].facts || {}; const san = String(cands[i].san || ''); return Boolean(f.capture || f.recapture || f.check || f.promotion || /[x+=]/.test(san)); };
  if (gap >= 20 && sound.some(forcing)) return sound;
  return [];
}

/** Severity of `c` against `best` (both scored for the mover), from their evaluations. */
function relative(c, best) {
  if (c === best) return 0;
  const cp = x => Math.max(-1500, Math.min(1500, x));
  const loss = Math.max(0, cp(best.cp) - cp(c.cp));
  const win = x => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp(x))) - 1);
  return severityOf({ winDrop: Math.max(0, win(best.cp) - win(c.cp)), loss: Math.min(1000, loss) });
}

/** The best of the obvious moves, or -1 (see obviousSet). */
export function obviousIndex(cands) {
  const set = obviousSet(cands);
  if (!set.length) return -1;
  return set.reduce((b, i) => (cands[i].cp > cands[b].cp ? i : b), set[0]);
}

/** Share of positions with an obvious move where the player did not play it, or null with too few. */
export function personalObviousMiss(rows, minPositions = 10) {
  let positions = 0, missed = 0;
  for (const r of rows) {
    const index = obviousIndex(r.cands);
    if (index < 0) continue;
    positions++;
    if (index !== r.y) missed++;
  }
  return positions >= minPositions ? Math.round((missed / positions) * 10000) / 10000 : null;
}

/** Latest rating per time class from stored games ({ timeClass, playerRating, playedAt }). */
export function ratingsFromGames(games) {
  const out = {};
  for (const g of games) {
    if (!g.playerRating) continue;
    const r = (out[g.timeClass] ||= { latest: null, latestAt: '', sum: 0, games: 0 });
    r.sum += g.playerRating; r.games++;
    if (String(g.playedAt || '') >= r.latestAt) { r.latest = g.playerRating; r.latestAt = String(g.playedAt || ''); }
  }
  return Object.fromEntries(Object.entries(out).map(([k, r]) => [k, { latest: r.latest, average: Math.round(r.sum / r.games), games: r.games }]));
}
