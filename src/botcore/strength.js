/*
 * Playing strength by rating. A bot should never play below the level of the player it imitates:
 * a 1700 player almost always takes a free queen, recaptures, and plays mate in one, and their
 * worst moves are smaller than a beginner's. These limits sit on top of the player's personal
 * model; repeated habits in the exact position (their traps) stay allowed.
 */
import { winPct } from './model.js';

/** [rating, largest win-chance drop allowed (percentage points), chance of missing an obvious move]. */
const TABLE = [
  [800, 35, 0.25],
  [1200, 28, 0.12],
  [1500, 22, 0.06],
  [1700, 18, 0.035],
  [2000, 13, 0.015],
  [2300, 9, 0.006],
  [2600, 6, 0.002],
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
 * Index of the move any player of a decent level would find, or -1. It must be the best evaluated
 * move, and either mate in one, or a capture / recapture / check / promotion that every other move
 * falls 20+ points of win chance behind, or the only move that keeps the position (others 35+ behind).
 */
export function obviousIndex(cands) {
  if (!cands?.length) return -1;
  let best = 0;
  for (let i = 1; i < cands.length; i++) if (cands[i].cp > cands[best].cp) best = i;
  const top = cands[best];
  if (String(top.san || '').endsWith('#')) return best;
  if (cands.length < 2) return -1;
  const bestPct = winPct(top.cp);
  const gap = Math.min(...cands.filter((_, i) => i !== best).map(c => bestPct - winPct(c.cp)));
  if (gap < 5) return -1;
  const f = top.facts || {};
  const forcing = Boolean(f.capture || f.recapture || f.check || f.promotion || String(top.san || '').includes('+'));
  if (gap >= 35) return best;
  if (gap >= 20 && forcing) return best;
  return -1;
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
