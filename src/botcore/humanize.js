/*
 * Playing like a person of a given rating, shared by the chess bots and the books' practice computers.
 * - How often a player of each rating plays the best move, a good one, an inaccuracy, a mistake or a
 *   blunder, measured as the win chance a move gives away compared with the best move.
 * - The largest loss a move of that rating may cause, and how often an obvious move is missed.
 * - How natural a move looks, so that a bot's mistakes are moves people play, not shuffling.
 */

/** Kinds of move by the win chance (percentage points) they give away compared with the best move. */
export const KINDS = ['best', 'good', 'inaccuracy', 'mistake', 'blunder'];
export const BANDS = [[0, 1.5], [1.5, 6], [6, 13], [13, 22], [22, Infinity]];

/**
 * [rating, chance of each kind (best, good, inaccuracy, mistake, blunder), largest drop allowed,
 * chance of missing an obvious move].
 */
const PROFILE = [
  [400, [0.10, 0.20, 0.25, 0.25, 0.20], 44, 0.25],
  [600, [0.125, 0.225, 0.25, 0.235, 0.165], 41, 0.05],
  [800, [0.15, 0.25, 0.25, 0.22, 0.13], 39, 0.03],
  [1200, [0.25, 0.30, 0.25, 0.15, 0.05], 33, 0.015],
  [1600, [0.35, 0.35, 0.20, 0.08, 0.02], 27, 0.006],
  [2000, [0.50, 0.35, 0.12, 0.025, 0.005], 19, 0.002],
  [2600, [0.70, 0.25, 0.04, 0.009, 0.001], 9, 0],
];

/** The rating's profile, interpolated between rows: { kinds: [5 chances], maxDrop, obviousMiss }. */
export function profileFor(rating) {
  const r = Math.max(PROFILE[0][0], Math.min(PROFILE[PROFILE.length - 1][0], Number(rating) || 1200));
  const i = Math.max(1, PROFILE.findIndex(row => row[0] >= r));
  const [r0, k0, d0, m0] = PROFILE[i - 1], [r1, k1, d1, m1] = PROFILE[i];
  const t = r1 === r0 ? 0 : (r - r0) / (r1 - r0);
  const mix = (a, b) => a + (b - a) * t;
  return { kinds: k0.map((k, j) => mix(k, k1[j])), maxDrop: mix(d0, d1), obviousMiss: mix(m0, m1) };
}

export function roll(chances, random) {
  const total = chances.reduce((a, b) => a + b, 0);
  if (total <= 0) return 0;
  let x = random() * total;
  for (let i = 0; i < chances.length; i += 1) { x -= chances[i]; if (x < 0) return i; }
  return 0;
}


/**
 * How natural a move looks for a person, from 0 (nobody plays this) to about 2 (the move everyone
 * considers). `own` are the side's own earlier moves (uci), latest last.
 */
export function naturalness(move, { moveNumber, own = [] }) {
  const last = own[own.length - 1], before = own[own.length - 2];
  // Straight back to where the piece just came from.
  if (last && move.from === last.slice(2, 4) && move.to === last.slice(0, 2)) return 0;
  const opening = moveNumber <= 12;
  const capture = Boolean(move.captured), check = /[+#]/.test(move.san);
  const backRank = move.color === 'w' ? '1' : '8';
  let score = 1;
  // The same piece a third time in a row, early in the game.
  if (opening && last && before && move.from === last.slice(2, 4) && last.slice(0, 2) === before.slice(2, 4) && !capture) score *= 0.15;
  else if (opening && last && move.from === last.slice(2, 4) && !capture && !check) score *= 0.5;
  if (move.flags.includes('k') || move.flags.includes('q')) score *= 2;
  if (move.piece === 'k' && !move.flags.includes('k') && !move.flags.includes('q') && !capture && moveNumber < 35) score *= 0.12;
  if (capture) score *= 1.6;
  if (check) score *= 1.3;
  if ((move.piece === 'n' || move.piece === 'b') && move.from[1] === backRank && moveNumber <= 15) score *= 1.6;
  if (move.piece !== 'p' && move.piece !== 'k' && move.to[1] === backRank && move.from[1] !== backRank && !capture) score *= 0.35;
  if (opening && move.piece === 'r' && !capture) score *= 0.35;
  if (opening && move.piece === 'q' && !capture && moveNumber <= 6) score *= 0.5;
  if (opening && move.piece === 'p' && 'ah'.includes(move.from[0]) && !capture) score *= 0.4;
  if (opening && move.piece === 'p' && 'de'.includes(move.from[0])) score *= 1.4;
  return score;
}

