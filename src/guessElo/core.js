/**
 * Guess the Elo rules shared by the server and the app: rating levels, which level each day gets,
 * which Chess.com games qualify, and how a guess is scored. Pure functions, so they are tested alone.
 */

/** Rating levels, lowest first. Each daily game and each pool game belongs to one. */
export const BANDS = Object.freeze([
  { id: 'beginner', min: 400, max: 899 },
  { id: 'novice', min: 900, max: 1299 },
  { id: 'club', min: 1300, max: 1699 },
  { id: 'advanced', min: 1700, max: 2099 },
  { id: 'expert', min: 2100, max: 2499 },
  { id: 'master', min: 2500, max: 3500 },
]);
export const BAND_IDS = Object.freeze(BANDS.map(b => b.id));
export const bandById = id => BANDS.find(b => b.id === id) || null;

/** The range a guess may take, and the picker's step. */
export const GUESS_MIN = 100;
export const GUESS_MAX = 3400;
export const GUESS_STEP = 25;

/** The first daily game: Daily #1. */
export const FIRST_DAY = '2026-12-13';
const DAY = 86_400_000;
export const dayNumber = date => Math.floor(Date.parse(`${date}T00:00:00Z`) / DAY);
/** "Daily #N" for a date (1 on the first day). */
export const dailyNumber = date => dayNumber(date) - dayNumber(FIRST_DAY) + 1;
export const isDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(dayNumber(value));
export const addDays = (date, n) => new Date((dayNumber(date) + n) * DAY).toISOString().slice(0, 10);

/** Small seeded generator (mulberry32), so a date always gets the same level. */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The six levels in this block's shuffled order (no fix at the edges). */
function rawBlock(block) {
  const rand = seeded(block * 2654435761 + 97);
  const order = [...BAND_IDS];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

/** One block of six days: every level once, in random order, never the same level two days running. */
export function blockOrder(block) {
  const order = rawBlock(block);
  const before = rawBlock(block - 1);
  if (order[0] === before[before.length - 1]) [order[0], order[1]] = [order[1], order[0]];
  return order;
}

/** The rating level of a date's daily game. */
export function bandForDate(date) {
  const day = dayNumber(date);
  const n = BAND_IDS.length;
  const block = Math.floor(day / n);
  return blockOrder(block)[day - block * n];
}

/** Points for one player's guess: 100 when exact, nothing from 400 off. */
export const pointsFor = (guess, truth) => Math.max(0, Math.round(100 - Math.abs(guess - truth) / 4));

/** Verdict from the average miss. */
export function verdictFor(averageMiss) {
  if (averageMiss <= 50) return 'spot_on';
  if (averageMiss <= 150) return 'close';
  if (averageMiss <= 300) return 'not_bad';
  return 'far_off';
}
export const VERDICT_TEXT = Object.freeze({ spot_on: 'Spot on', close: 'Good guess', not_bad: 'Not bad', far_off: 'Far off' });

/** The full score of a guess ({ white, black }) against the truth: out of 200, with the misses. */
export function scoreGuess(guess, truth) {
  const whiteMiss = Math.abs(guess.white - truth.white);
  const blackMiss = Math.abs(guess.black - truth.black);
  const score = pointsFor(guess.white, truth.white) + pointsFor(guess.black, truth.black);
  return { score, whiteMiss, blackMiss, verdict: verdictFor((whiteMiss + blackMiss) / 2) };
}

/** A guess within range and on the picker's grid, or null. */
export function cleanGuess(value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < GUESS_MIN || n > GUESS_MAX) return null;
  return n;
}

const DRAWS = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient']);
const LOSSES = new Set(['checkmated', 'resigned', 'timeout', 'lose']);

/** How a game ended, from Chess.com's result codes: { result, termination } or null when it does not count. */
export function outcomeOf(whiteCode, blackCode) {
  if (whiteCode === 'win' && LOSSES.has(blackCode)) return { result: '1-0', termination: blackCode };
  if (blackCode === 'win' && LOSSES.has(whiteCode)) return { result: '0-1', termination: whiteCode };
  if (DRAWS.has(whiteCode) && whiteCode === blackCode) return { result: '1/2-1/2', termination: whiteCode };
  return null;
}

export const MIN_PLIES = 30;
export const MAX_PLIES = 160;
export const MAX_GAP = 400;

/**
 * Whether a Chess.com game (the JSON of a monthly archive) can be used for `band`: standard rated blitz or
 * rapid, finished normally, both ratings inside the level and no more than 400 apart. Move count is
 * checked later, once the moves are read. Returns the reason it fails, or null when it qualifies.
 */
export function rejectReason(game, band) {
  if (!game || game.rules !== 'chess') return 'variant';
  if (game.rated !== true) return 'unrated';
  if (game.time_class !== 'blitz' && game.time_class !== 'rapid') return 'time_class';
  if (!game.pgn || !game.uuid) return 'incomplete';
  if (game.initial_setup && !String(game.initial_setup).startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq')) return 'setup';
  const w = Number(game.white?.rating), b = Number(game.black?.rating);
  if (!Number.isInteger(w) || !Number.isInteger(b)) return 'rating';
  const level = bandById(band);
  if (!level) return 'band';
  if (w < level.min || w > level.max || b < level.min || b > level.max) return 'band';
  if (Math.abs(w - b) > MAX_GAP) return 'gap';
  if (!outcomeOf(game.white?.result, game.black?.result)) return 'result';
  return null;
}

/**
 * The next player to visit when walking toward a level: an opponent from `games` whose rating is nearest
 * the level's middle, picked at random among the three nearest, skipping names already visited.
 */
export function nextHop(games, band, visited = new Set(), rand = Math.random) {
  const level = bandById(band);
  const target = (level.min + Math.min(level.max, 2900)) / 2;
  const seen = new Map();
  for (const game of games || []) {
    if (game?.rules !== 'chess') continue;
    for (const side of [game.white, game.black]) {
      const name = String(side?.username || '').toLowerCase();
      const rating = Number(side?.rating);
      if (!name || visited.has(name) || !Number.isFinite(rating)) continue;
      const distance = Math.abs(rating - target);
      if (!seen.has(name) || seen.get(name).distance > distance) seen.set(name, { name, distance });
    }
  }
  const nearest = [...seen.values()].sort((a, b) => a.distance - b.distance).slice(0, 3);
  if (!nearest.length) return null;
  return nearest[Math.floor(rand() * nearest.length)].name;
}

/** "180+2" → { base: 3, increment: 2 } (minutes and seconds); null when it is not a simple clock. */
export function clockOf(timeControl) {
  const m = /^(\d+)(?:\+(\d+))?$/.exec(String(timeControl || ''));
  if (!m) return null;
  const seconds = Number(m[1]);
  return { base: seconds % 60 ? Math.round((seconds / 60) * 10) / 10 : seconds / 60, increment: Number(m[2] || 0) };
}

/** Seconds left until the next local midnight, for the countdown to the next daily game. */
export function secondsToMidnight(now = new Date()) {
  const next = new Date(now);
  next.setHours(24, 0, 0, 0);
  return Math.max(0, Math.round((next - now) / 1000));
}
