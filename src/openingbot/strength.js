/*
 * Out of the book, the practice computer plays at a chosen rating. Stockfish's own Elo limit does not
 * go below 1320, so the engine searches normally and the move is then chosen among its lines: moves
 * that lose more win chance than the rating allows are never played, better moves are more likely,
 * and an obvious move (mate, a free piece) is missed only as often as players of that rating miss it.
 */
import { ratingLimits } from '../botcore/strength.js';
import { winPct } from '../botcore/model.js';

export const PRACTICE_MIN = 800;
export const PRACTICE_MAX = 2600;

/** Search depth: weaker levels look less far ahead. */
export function depthFor(rating) {
  if (rating < 1300) return 6;
  if (rating < 1700) return 8;
  if (rating < 2100) return 11;
  return 14;
}

/** Engine lines to compare: more choices for weaker levels. */
export const linesFor = rating => (rating < 1700 ? 6 : 4);

/**
 * `lines` are engine lines best first: [{ move, cp }], cp for the side to move after nothing is
 * played (the score of the line). Returns the chosen line.
 */
export function pickAtStrength(lines, rating, random = Math.random) {
  const usable = (lines || []).filter(l => l?.move);
  if (usable.length <= 1) return usable[0] || null;
  const { maxDrop, obviousMiss } = ratingLimits(rating);
  const best = winPct(usable[0].cp);
  const scored = usable.map(l => ({ line: l, drop: Math.max(0, best - winPct(l.cp)) })).filter(c => c.drop <= maxDrop);
  if (scored.length <= 1) return usable[0];
  // An obvious move: every other move is far worse. Players of this level find it most of the time.
  const obvious = scored.slice(1).every(c => c.drop >= 20);
  if (obvious && random() >= obviousMiss) return usable[0];
  const temperature = Math.max(2, maxDrop / 3);
  const weights = scored.map(c => Math.exp(-c.drop / temperature));
  const total = weights.reduce((a, b) => a + b, 0);
  let roll = random() * total;
  for (let i = 0; i < scored.length; i += 1) { roll -= weights[i]; if (roll < 0) return scored[i].line; }
  return scored[scored.length - 1].line;
}

/** Author's range, made safe: whole steps of 50 inside PRACTICE_MIN..PRACTICE_MAX, min ≤ max. */
export function normalizePractice(input) {
  if (input === null) return null;
  if (!input || typeof input !== 'object') throw new Error('Practice settings must be an object.');
  const round = v => Math.round(Number(v) / 50) * 50;
  const min = round(input.minRating ?? 1000), max = round(input.maxRating ?? 1200);
  if (!Number.isFinite(min) || !Number.isFinite(max) || min < PRACTICE_MIN || max > PRACTICE_MAX)
    throw new Error(`The computer's strength must be between ${PRACTICE_MIN} and ${PRACTICE_MAX}.`);
  if (min > max) throw new Error('The lowest strength must not be above the highest.');
  return { enabled: input.enabled === true, minRating: min, maxRating: max };
}

/** Levels the student can choose, in steps of 100 (or 50 for narrow ranges), always both ends. */
export function levelsIn(min, max) {
  const step = max - min <= 200 ? 50 : 100;
  const out = [];
  for (let r = min; r < max; r += step) out.push(r);
  out.push(max);
  return out;
}
