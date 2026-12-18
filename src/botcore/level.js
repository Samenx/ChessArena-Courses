/*
 * How well a bot plays, in one place. The bot's level is a number people can check: the average number of
 * centipawns its moves give away compared with the best move (ACPL), the same figure a game review shows.
 *
 *   ACPL_TABLE   what players of each rating give away per move (from published averages by rating).
 *   a bot        plays so that its own ACPL matches that of the player it copies: the player's measured ACPL
 *                (shrunk towards the table when there are few moves), never a hand-typed share of "blunders".
 *   a move       every candidate gets the weight  natural × style × (1 + loss / (k·T))^-k , so a move that
 *                gives away more is rarer, a free piece is almost never left, and nothing is random. T is the
 *                scale found by calibration (scripts/calibrate-bots.mjs) so the bot's measured ACPL is the target.
 *
 * Nothing here needs the engine: it runs on the player's device and in the tests.
 */

/** [rating, ACPL]: centipawns given away per move by players of that rating (evaluations clipped at ±1000). */
export const ACPL_TABLE = [[400, 135], [800, 105], [1200, 82], [1600, 59.5], [2000, 41], [2400, 28.3], [2800, 19.5]];

/** Fewest of the player's own moves (after the opening) before their measured ACPL counts at all. */
export const MIN_PERSONAL_MOVES = 60;
/** Their ACPL is never trusted beyond this multiple of the table: a quick analysis can over- or under-state it. */
export const PERSONAL_RANGE = [0.6, 1.7];

const lerp = (a, b, t) => a + (b - a) * t;

/** Table ACPL for a rating, interpolated in log space and clamped at both ends. */
export function targetAcpl(rating) {
  const r = Number(rating) || 1200;
  const t = ACPL_TABLE;
  if (r <= t[0][0]) return t[0][1];
  if (r >= t[t.length - 1][0]) return t[t.length - 1][1];
  const i = t.findIndex(row => row[0] >= r);
  const [r0, a0] = t[i - 1], [r1, a1] = t[i];
  return Math.exp(lerp(Math.log(a0), Math.log(a1), (r - r0) / (r1 - r0)));
}

/** The player's average loss per move from their analysed moves ({ phase, loss } rows), or null with too few. */
export function personalAcpl(rows) {
  const list = rows.filter(r => r.phase !== 'opening' && Number.isFinite(r.loss));
  if (list.length < MIN_PERSONAL_MOVES) return null;
  const acpl = list.reduce((s, r) => s + Math.min(500, Math.max(0, r.loss)), 0) / list.length;
  return { acpl: Math.round(acpl * 10) / 10, moves: list.length };
}

/**
 * The ACPL the bot plays at: the player's own, pulled towards the table for their rating when it rests on
 * few moves, and kept within PERSONAL_RANGE of it. `personal` is { acpl, moves } or null.
 */
export function botAcpl(rating, personal = null) {
  const table = targetAcpl(rating);
  if (!personal || !(personal.acpl > 0)) return table;
  const trust = personal.moves / (personal.moves + 250);
  const mixed = Math.exp(lerp(Math.log(table), Math.log(personal.acpl), trust));
  return Math.max(table * PERSONAL_RANGE[0], Math.min(table * PERSONAL_RANGE[1], mixed));
}

/**
 * Calibrated scale per rating: [rating, k, cap, a, b] with  ln T = a + b·ln ACPL  (T in centipawns).
 * k is how heavy the tail of bad moves is; cap is the most a move may give away (win-chance points, so a
 * 1000 player may drop a piece but never the queen for nothing). Filled in by scripts/calibrate-bots.mjs.
 */
export const SCALE = [
  [400, 4, 50, -7.22, 3.163],
  [800, 4, 45, -12.738, 3.942],
  [1200, 4, 40, -12.225, 3.978],
  [1600, 4, 32, -12.585, 4.255],
  [2000, 4, 26, -10.12, 3.884],
  [2400, 4, 18, -2.49, 1.841],
  [2800, 4, 10, -11.279, 5.077],
];

/** k, cap and ln T = a + b ln ACPL for a rating (interpolated between the calibrated rows). */
export function scaleFor(rating) {
  const r = Number(rating) || 1200;
  if (r <= SCALE[0][0]) return { k: SCALE[0][1], cap: SCALE[0][2], a: SCALE[0][3], b: SCALE[0][4] };
  const last = SCALE[SCALE.length - 1];
  if (r >= last[0]) return { k: last[1], cap: last[2], a: last[3], b: last[4] };
  const i = SCALE.findIndex(row => row[0] >= r);
  const [r0, k0, c0, a0, b0] = SCALE[i - 1], [r1, k1, c1, a1, b1] = SCALE[i], t = (r - r0) / (r1 - r0);
  return { k: lerp(k0, k1, t), cap: lerp(c0, c1, t), a: lerp(a0, a1, t), b: lerp(b0, b1, t) };
}

/** The tail scale T (centipawns) for a rating and the ACPL the bot should play at. */
export const temperatureFor = (rating, acpl) => {
  const s = scaleFor(rating);
  return Math.exp(s.a + s.b * Math.log(acpl));
};

/** Severity in points → the centipawn scale the tail works in (about 11 cp per point near equality). */
export const CP_PER_POINT = 11;

/**
 * Weight of a move that gives away `sev` points: 1 for a best move, falling smoothly. Past the rating's cap it
 * is 0. The weights are relative; callers multiply them by how natural the move looks and by the player's style.
 */
export function tailWeight(sev, { k, T, cap }) {
  if (sev > cap) return 0;
  return Math.pow(1 + (sev * CP_PER_POINT) / (k * T), -k);
}

/**
 * Probabilities over candidates for a bot of `rating` playing at `acpl`.
 * `items` are { sev (points given away), natural (0..2), style (0..1), mated }.
 * `obvious` lists the indices of moves any player of that level finds (a recapture, free material, mate in
 * one, the only saving move): they are played except for the small `miss` chance, so the average loss is spent
 * where players actually go wrong, in the positions where the right move is not obvious.
 * `override` ({ k, T, cap }) replaces the calibrated scale (used by the calibration itself).
 * If every move is past the cap or mated, the best (smallest sev) move gets everything.
 */
export function levelProbs(items, { rating, acpl, obvious = [], miss = 0, override = null }) {
  const s = override || { ...scaleFor(rating), T: temperatureFor(rating, acpl ?? targetAcpl(rating)) };
  const T = override ? override.T : s.T;
  const weigh = pool => items.map((x, i) => (!pool(i) || x.mated ? 0
    : tailWeight(x.sev, { k: s.k, T, cap: s.cap }) * ((x.natural ?? 1) <= 0 ? 0 : Math.max(x.natural ?? 1, 0.02)) * (x.style ?? 1)));
  const norm = w => { const z = w.reduce((a, b) => a + b, 0); return z > 0 ? w.map(x => x / z) : null; };
  let all = norm(weigh(() => true));
  if (!all) {
    let best = 0;
    items.forEach((x, i) => { if (x.sev < items[best].sev) best = i; });
    return items.map((_, i) => (i === best ? 1 : 0));
  }
  const set = new Set(obvious);
  const only = set.size ? norm(weigh(i => set.has(i))) : null;
  if (!only) return all;
  return all.map((p, i) => (1 - miss) * only[i] + miss * p);
}
