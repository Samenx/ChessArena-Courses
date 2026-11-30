/*
 * How long the bot "thinks" before its move appears, so it plays at a human pace instead of
 * instantly. Faster in the opening and for obvious moves, slower in longer time controls, never
 * more than a small share of its remaining clock.
 */
const RANGE = { bullet: [300, 900], blitz: [700, 2200], rapid: [1200, 3500], classical: [1500, 4500], daily: [1500, 4500] };
export const MAX_THINK = 5000;

/** Milliseconds to think. `random` returns [0, 1). */
export function thinkMs({ timeClass = 'blitz', ply = 0, obvious = false, remainingMs = null, random = Math.random } = {}) {
  const [lo, hi] = RANGE[timeClass] || RANGE.blitz;
  let ms = lo + (hi - lo) * random() ** 1.5; // most moves quick, some long
  if (ply < 8) ms *= 0.4; // known opening moves come fast
  if (obvious) ms *= 0.45; // recaptures, free material, mate in one
  if (Number.isFinite(remainingMs)) ms = Math.min(ms, remainingMs / 30);
  return Math.round(Math.max(150, Math.min(MAX_THINK, ms)));
}

export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
