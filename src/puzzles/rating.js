/*
 * Puzzle ratings. A puzzle is an opponent with a rating: solve it and you win, use a hint and it is a
 * draw, play a wrong move and it wins. Pure, shared by the page (what is at stake) and the server (what counts).
 */
/** Everyone starts at the foot of the climb. */
export const START_RATING = 300;
export const MIN_RATING = 100, MAX_RATING = 3200;
export const RESULTS = { win: 1, draw: 0.5, loss: 0 };
/** "Call it": the learner says they have seen everything before moving, and plays for half as much again. */
export const CALLED = 1.5;

export const clampRating = value => Math.max(MIN_RATING, Math.min(MAX_RATING, Math.round(value)));
export const expected = (you, them) => 1 / (1 + 10 ** ((them - you) / 400));

/*
 * Glicko-2, the system Lichess uses for puzzles, one puzzle per rating period. Besides the rating, each
 * player has a deviation (RD): how unsure the rating still is. A new player is very unsure, so the first
 * results move them a long way; the RD shrinks with every puzzle and the steps settle near ±11.
 * Lichess starts everyone at 1500 with an RD of 500. Here everyone starts at the foot of the climb, so a
 * smaller start (350) keeps a beginner's first miss from dropping them to the floor.
 */
export const START_RD = 350, MIN_RD = 60, START_VOL = 0.06, TAU = 0.5;
/** A puzzle's rating is known well enough; its RD is fixed. */
export const PUZZLE_RD = 80;
const SCALE = 173.7178;
const clampRd = rd => Math.max(MIN_RD, Math.min(START_RD, rd));
const gOf = phi => 1 / Math.sqrt(1 + 3 * phi ** 2 / Math.PI ** 2);

/** The RD of a player who played `played` puzzles before deviations were stored. */
export function seedDeviation(played = 0) {
  let phi = START_RD / SCALE;
  const g = gOf(PUZZLE_RD / SCALE), v = 1 / (g ** 2 * 0.25), sigma = START_VOL;
  for (let i = 0; i < Math.min(played, 300) && phi * SCALE > MIN_RD; i++) phi = 1 / Math.sqrt(1 / (phi ** 2 + sigma ** 2) + 1 / v);
  return clampRd(phi * SCALE);
}
const deviationOf = player => (Number.isFinite(player.rd) ? clampRd(player.rd) : seedDeviation(player.played));
const volatilityOf = player => (Number.isFinite(player.vol) && player.vol > 0 ? player.vol : START_VOL);

/** One Glicko-2 update against a puzzle: { rating (unrounded), rd, vol }. `score` is 1, 0.5 or 0. */
export function glicko({ rating, rd, vol }, puzzle, score) {
  const mu = (rating - 1500) / SCALE, phi = rd / SCALE, muJ = (puzzle - 1500) / SCALE;
  const g = gOf(PUZZLE_RD / SCALE);
  const E = 1 / (1 + Math.exp(-g * (mu - muJ)));
  const v = 1 / (g ** 2 * E * (1 - E));
  const delta = v * g * (score - E);
  // the new volatility, by the Illinois method of Glickman's paper
  const a = Math.log(vol ** 2);
  const f = x => (Math.exp(x) * (delta ** 2 - phi ** 2 - v - Math.exp(x))) / (2 * (phi ** 2 + v + Math.exp(x)) ** 2) - (x - a) / TAU ** 2;
  let A = a, B;
  if (delta ** 2 > phi ** 2 + v) B = Math.log(delta ** 2 - phi ** 2 - v);
  else { let k = 1; while (f(a - k * TAU) < 0 && k < 100) k += 1; B = a - k * TAU; }
  let fA = f(A), fB = f(B);
  for (let i = 0; Math.abs(B - A) > 1e-6 && i < 100; i++) {
    const C = A + (A - B) * fA / (fB - fA), fC = f(C);
    if (fC * fB <= 0) { A = B; fA = fB; } else fA /= 2;
    B = C; fB = fC;
  }
  const nextVol = Math.exp(A / 2);
  const phiNext = 1 / Math.sqrt(1 / (phi ** 2 + nextVol ** 2) + 1 / v);
  return { rating: 1500 + (mu + phiNext ** 2 * g * (score - E)) * SCALE, rd: clampRd(phiNext * SCALE), vol: nextVol };
}

/** Points won or lost, and the new RD and volatility. A win is always worth at least 1, a loss costs at least 1. */
function update({ rating, rd, vol, played = 0, puzzle, result, called = false }) {
  const player = { rating, rd, vol, played };
  const next = glicko({ rating, rd: deviationOf(player), vol: volatilityOf(player) }, puzzle, RESULTS[result]);
  let delta = Math.round((next.rating - rating) * (called ? CALLED : 1));
  if (result === 'win') delta = Math.max(1, delta);
  if (result === 'loss') delta = Math.min(-1, delta);
  return { delta: clampRating(rating + delta) - rating, rd: Math.round(next.rd * 10) / 10, vol: next.vol };
}
/** Points won or lost on this puzzle. Pass the player's `rd` and `vol` when known; `played` stands in for an old player's RD. */
export const ratingChange = input => update(input).delta;

/** A puzzle's own rating drifts with its results, but never leaves the range its author gave it. */
export function puzzleDrift({ rating, puzzle, result, min, max }) {
  const next = puzzle + 6 * ((1 - RESULTS[result]) - expected(puzzle, rating));
  return Math.round(Math.max(min, Math.min(max, next)));
}

/** The strength to look for: the learner's Elo, and a little more. */
export const targetRating = rating => rating + 20;

/** The rematch is won: the points the puzzle took come back. */
export function returnPoints(player, owed) {
  const rating = clampRating(player.rating + owed);
  return { ...player, rating, peak: Math.max(player.peak, rating), history: [...player.history, { rating, result: 'back', title: '' }].slice(-60) };
}

export const freshPlayer = rating => ({ rating, rd: START_RD, vol: START_VOL, peak: rating, played: 0, won: 0, drawn: 0, streak: 0, bestStreak: 0, bestWin: 0, history: [] });

/** The player after one rated puzzle: { player, delta }. There is one rating, whatever the category. */
export function applyResult(player, { puzzle, result, called = false, title = '' }) {
  const { delta, rd, vol } = update({ rating: player.rating, rd: player.rd, vol: player.vol, played: player.played, puzzle, result, called });
  const rating = player.rating + delta;
  const streak = result === 'win' ? player.streak + 1 : 0;
  return {
    delta,
    player: {
      ...player, rating, rd, vol, streak,
      peak: Math.max(player.peak, rating), played: player.played + 1, won: player.won + (result === 'win' ? 1 : 0), drawn: player.drawn + (result === 'draw' ? 1 : 0),
      bestStreak: Math.max(player.bestStreak, streak), bestWin: result === 'win' ? Math.max(player.bestWin, puzzle) : player.bestWin,
      history: [...player.history, { rating, result, title }].slice(-60),
    },
  };
}
