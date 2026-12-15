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
/** New players move fast to where they belong, then settle. */
export const kFactor = played => (played < 12 ? 48 : played < 40 ? 28 : 18);

/**
 * Strong players start at the bottom too, so early on a run of wins lifts them quickly: from the third win in
 * a row a win pays double, from the sixth triple, until 40 puzzles are played.
 */
export const CLIMB_UNTIL = 40;
export const climbBoost = (played, streak) => (played >= CLIMB_UNTIL || streak < 2 ? 1 : streak < 5 ? 2 : 3);

/** Points won or lost. A win is always worth at least 1, a loss costs at least 1. `streak` is the wins before it. */
export function ratingChange({ rating, puzzle, played = 0, streak = 0, result, called = false }) {
  const raw = kFactor(played) * (called ? CALLED : 1) * (result === 'win' ? climbBoost(played, streak) : 1) * (RESULTS[result] - expected(rating, puzzle));
  let delta = Math.round(raw);
  if (result === 'win') delta = Math.max(1, delta);
  if (result === 'loss') delta = Math.min(-1, delta);
  return clampRating(rating + delta) - rating;
}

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

export const freshPlayer = rating => ({ rating, peak: rating, played: 0, won: 0, drawn: 0, streak: 0, bestStreak: 0, bestWin: 0, history: [] });

/** The player after one rated puzzle: { player, delta }. There is one Elo, whatever the category. */
export function applyResult(player, { puzzle, result, called = false, title = '' }) {
  const delta = ratingChange({ rating: player.rating, puzzle, played: player.played, streak: player.streak, result, called });
  const rating = player.rating + delta;
  const streak = result === 'win' ? player.streak + 1 : 0;
  return {
    delta,
    player: {
      ...player, rating, streak,
      peak: Math.max(player.peak, rating), played: player.played + 1, won: player.won + (result === 'win' ? 1 : 0), drawn: player.drawn + (result === 'draw' ? 1 : 0),
      bestStreak: Math.max(player.bestStreak, streak), bestWin: result === 'win' ? Math.max(player.bestWin, puzzle) : player.bestWin,
      history: [...player.history, { rating, result, title }].slice(-60),
    },
  };
}
