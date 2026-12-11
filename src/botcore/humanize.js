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
  [400, [0.20, 0.30, 0.25, 0.17, 0.08], 30, 0.10],
  [600, [0.26, 0.32, 0.23, 0.14, 0.05], 27, 0.04],
  [800, [0.33, 0.33, 0.20, 0.11, 0.03], 24, 0.02],
  [1200, [0.46, 0.33, 0.15, 0.055, 0.005], 18, 0.008],
  [1600, [0.58, 0.31, 0.09, 0.02, 0], 13, 0.003],
  [2000, [0.70, 0.25, 0.045, 0.005, 0], 9, 0.001],
  [2600, [0.85, 0.14, 0.01, 0, 0], 5, 0],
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

/** How often a beginner plays a silly move (a piece left hanging, a capture not taken back). None above 400. */
export const sillyChance = rating => {
  const r = Number(rating) || 1200;
  return r < 250 ? 0.25 : r <= 400 ? 0.1 : 0;
};

/**
 * A beginner's silly move, or null (nearly always null; see sillyChance). `moves` are { drop, natural, mated }.
 * Ignores the obvious-move rule and the rating's loss limit, but never walks into a forced mate and
 * never moves a piece straight back (nobody plays that).
 */
export function sillyMove(moves, rating, random) {
  const chance = sillyChance(rating);
  if (!chance || random() >= chance) return null;
  const pool = moves.filter(m => m.drop > BANDS[3][0] && m.natural > 0 && !m.mated);
  return pool.length ? pool[roll(pool.map(m => m.natural), random)] : null;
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


/** The kind (index into KINDS) of a move that gives away `severity` points. */
export const kindOf = severity => Math.max(0, BANDS.findIndex(([lo, hi]) => severity <= hi && (lo === 0 || severity > lo)));

/** Fewest decisions before a player's own mix of move kinds is trusted (overall, per game stage). */
export const MIN_KIND_DECISIONS = 100, MIN_PHASE_DECISIONS = 60;

/**
 * The player's own mix of move kinds, from their analysed moves: { all, opening?, middlegame?, endgame? },
 * each five shares (best … blunder), or null with too few moves. `rows` are { phase, severity }.
 */
export function personalKinds(rows) {
  const mix = list => {
    const counts = [0, 0, 0, 0, 0];
    for (const r of list) counts[kindOf(r.severity)] += 1;
    return counts.map(n => Math.round((n / list.length) * 10000) / 10000);
  };
  if (rows.length < MIN_KIND_DECISIONS) return null;
  const out = { all: mix(rows) };
  for (const phase of ['opening', 'middlegame', 'endgame']) {
    const list = rows.filter(r => r.phase === phase);
    if (list.length >= MIN_PHASE_DECISIONS) out[phase] = mix(list);
  }
  return out;
}

/**
 * The chances the bot plays each kind of move: the player's own mix, but never more errors
 * (inaccuracies, mistakes, blunders together) than players of their rating make. A quick analysis
 * can call a sound move an error; the player is never imitated as weaker than their rating.
 */
export function blendKinds(personal, table) {
  if (!personal) return table;
  const errors = k => k[2] + k[3] + k[4];
  const e = Math.min(errors(personal), errors(table));
  const pe = errors(personal), pg = personal[0] + personal[1];
  const share = (k, i, total) => (total > 0 ? k[i] / total : null);
  const out = [0, 1].map(i => (1 - e) * (share(personal, i, pg) ?? share(table, i, table[0] + table[1]) ?? (i ? 0 : 1)));
  for (const i of [2, 3, 4]) out.push(e * (share(personal, i, pe) ?? share(table, i, errors(table)) ?? 0));
  return out;
}
