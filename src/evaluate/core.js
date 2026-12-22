/**
 * Evaluate the Position: the rules shared by the server, the page and the tests. Pure functions.
 *
 * A position is shown; the player first judges who stands better (seven stops), may write down candidate
 * moves, then commits to one move. The server grades the move from the engine lines it stored, so the
 * answer never has to be trusted to the browser.
 *
 * Engine lines are stored as the engine gives them: [{ move, cp, pv }], best first, scores for the side
 * to move. The judgment is about White's point of view (White better is positive), like an eval bar.
 */
import { winChance } from '../bots/review.js';
import { RESULTS, clampRating, freshPlayer } from '../puzzles/rating.js';

export { winChance };

// ---------------------------------------------------------------- judging the position

/** The seven stops of the judgment slider, Black winning first. `max` is the top of the stop, in centipawns for White. */
export const JUDGMENTS = Object.freeze([
  { value: -3, label: 'Black is winning', max: -250 },
  { value: -2, label: 'Black is clearly better', max: -100 },
  { value: -1, label: 'Black is slightly better', max: -35 },
  { value: 0, label: 'Equal', max: 35 },
  { value: 1, label: 'White is slightly better', max: 100 },
  { value: 2, label: 'White is clearly better', max: 250 },
  { value: 3, label: 'White is winning', max: Infinity },
]);
export const judgmentLabel = value => JUDGMENTS.find(j => j.value === value)?.label || 'Equal';

/** The right stop for a score from White's side. */
export function judgmentOf(whiteCp) {
  return JUDGMENTS.find(j => whiteCp < j.max || (j.max === Infinity))?.value ?? 0;
}

/** A score for the side to move, seen from White. */
export const whiteCp = (cp, turn) => (turn === 'w' ? cp : -cp);

export const JUDGE_POINTS = 30;
export const MOVE_POINTS = 70;
export const SPEED_POINTS = 10;

/** Points for the judgment: right stop 30, one stop off 15, further 0. */
export function judgmentPoints(guess, truth) {
  const off = Math.abs(Number(guess) - truth);
  return off === 0 ? JUDGE_POINTS : off === 1 ? JUDGE_POINTS / 2 : 0;
}

// ---------------------------------------------------------------- grading the move

/** Win chance (0–100) a move may lose and still count as one of the right moves. */
export const STRONG = 3;
/** The engine's next choice must lose at least this much: the position has a clearly best idea. */
export const CLEAR_GAP = 7;

/** Marks for a committed move, best first; `max` is the win chance it may give away. */
export const MOVE_MARKS = Object.freeze([
  { key: 'best', label: 'Best', points: 70 },
  { key: 'excellent', label: 'Excellent', max: STRONG, points: 60 },
  { key: 'good', label: 'Good', max: 6, points: 35 },
  { key: 'inaccuracy', label: 'Inaccuracy', max: 12, points: 12 },
  { key: 'mistake', label: 'Mistake', max: Infinity, points: 0 },
]);
export const moveMark = key => MOVE_MARKS.find(m => m.key === key) || MOVE_MARKS[MOVE_MARKS.length - 1];

/**
 * How good `uci` is, from the stored lines: { mark, loss, cp, known }. A move the engine did not list is
 * at least as bad as its last listed line (`known: false`), so a move cannot do better by not being listed.
 */
export function gradeMove(lines, uci) {
  if (!Array.isArray(lines) || !lines.length) return { mark: 'mistake', loss: 100, cp: null, known: false };
  const best = lines[0];
  const listed = lines.find(l => l.move === uci);
  const cp = listed ? listed.cp : lines[lines.length - 1].cp;
  const loss = Math.max(0, winChance(best.cp) - winChance(cp));
  let mark;
  if (listed && uci === best.move) mark = 'best';
  else if (!listed) mark = MOVE_MARKS.find(m => m.max !== undefined && Math.max(loss, CLEAR_GAP) <= m.max).key;
  else mark = MOVE_MARKS.find(m => m.max !== undefined && loss <= m.max).key;
  return { mark, loss: Math.round(loss * 10) / 10, cp, known: Boolean(listed) };
}

/** The moves that count as right: the best one, and any the engine scores within STRONG of it. */
export function rightMoves(lines) {
  if (!lines?.length) return [];
  const top = winChance(lines[0].cp);
  return lines.filter(l => top - winChance(l.cp) <= STRONG).map(l => l.move);
}

/** Up to 10 points for a right move found fast: full within a minute, nothing after five. */
export function speedPoints(mark, thinkMs) {
  if (mark !== 'best' && mark !== 'excellent') return 0;
  const s = Math.max(0, Number(thinkMs) || 0) / 1000;
  if (s <= 60) return SPEED_POINTS;
  if (s >= 300) return 0;
  return Math.round(SPEED_POINTS * (1 - (s - 60) / 240));
}

/** The whole score: { judge, move, speed, total } out of 100 (+10 for speed). */
export function scoreAnswer({ judgment, truth, mark, thinkMs }) {
  const judge = judgmentPoints(judgment, truth);
  const move = moveMark(mark).points;
  const speed = speedPoints(mark, thinkMs);
  return { judge, move, speed, total: judge + move + speed };
}

/** The result for the rating: a right move wins, a good one draws, the rest lose. */
export const ratingResult = mark => (mark === 'best' || mark === 'excellent' ? 'win' : mark === 'good' ? 'draw' : 'loss');

export const START_RATING = 1200;
export const freshEvaluator = () => ({ ...freshPlayer(START_RATING), themes: {}, sinceRematch: 0 });

/** The skill map after one answer: found / seen per theme. */
export function recordTheme(themes = {}, theme, found) {
  const t = themes[theme] || { seen: 0, found: 0 };
  return { ...themes, [theme]: { seen: t.seen + 1, found: t.found + (found ? 1 : 0) } };
}

/** The weakest theme with at least 3 tries, or null. */
export function weakestTheme(themes = {}) {
  const tried = Object.entries(themes).filter(([, t]) => t.seen >= 3);
  if (!tried.length) return null;
  tried.sort((a, b) => a[1].found / a[1].seen - b[1].found / b[1].seen || b[1].seen - a[1].seen);
  return tried[0][0];
}

// ---------------------------------------------------------------- choosing positions

/** How hard each idea tends to be for people: added to a position's rating. */
const THEME_DIFFICULTY = { pawn_break: 0, outpost: 0, open_file: -150, weak_pawn: 50, worst_piece: 150, prophylaxis: 250, king_safety: -50, space: -100, restrict: 200, improve: 100 };

/**
 * Does a position have one clearly best quiet idea? From the engine lines (multipv 5) and the best move's
 * facts. Returns { ok, reason, gap, strong }.
 */
export function judgeLines(lines, bestFacts) {
  if (!Array.isArray(lines) || lines.length < 3) return { ok: false, reason: 'too few moves' };
  if (bestFacts.capture || bestFacts.check || bestFacts.promotion) return { ok: false, reason: 'the best move is forcing' };
  if (Math.abs(lines[0].cp) > 250) return { ok: false, reason: 'already decided' };
  const top = winChance(lines[0].cp);
  const strong = lines.filter(l => top - winChance(l.cp) <= STRONG);
  if (strong.length > 2) return { ok: false, reason: 'several moves are as good' };
  const next = lines[strong.length];
  if (!next) return { ok: false, reason: 'too few moves' };
  const gap = top - winChance(next.cp);
  if (gap < CLEAR_GAP) return { ok: false, reason: 'no clearly best idea', gap };
  return { ok: true, gap: Math.round(gap * 10) / 10, strong: strong.map(l => l.move) };
}

/**
 * The quality of a candidate position, 0–100, from the checks of the plan:
 * a named idea (confidence), the idea lasts in the engine's line, the advantage is not material,
 * a human chose the move or the same plan, and how clear the gap is.
 */
export function qualityScore({ confidence = 0, lasts = false, swing = 9, human = false, sameTheme = false, gap = 0, theme = 'improve' }) {
  if (theme === 'improve' || swing > 1) return 0;
  let score = Math.round(confidence * 45);
  if (lasts) score += 20;
  if (human) score += 20; else if (sameTheme) score += 12;
  score += Math.min(15, Math.round((gap - CLEAR_GAP) * 1.5) + 8);
  return Math.max(0, Math.min(100, score));
}

/** 'live' (shown to players), 'review' (an admin decides) or null (dropped). */
export const LIVE_QUALITY = 78;
export const REVIEW_QUALITY = 58;
export const statusFor = quality => (quality >= LIVE_QUALITY ? 'live' : quality >= REVIEW_QUALITY ? 'review' : null);

/**
 * A position's starting rating and the range it may drift in, from about 900 (one move stands far above the
 * rest, the master played it, a short search sees it) to about 2400 (a small edge, one narrow answer, an
 * idea even the engine only finds when it looks deeper). The answers then move it to where it belongs.
 * `quickAgrees`: a shallow search already picks the best move (false: it does not; unknown: left out).
 */
export function positionRating({ gap = 10, theme = 'improve', masterFound = false, strongCount = 1, quickAgrees, evalCp = 100 }) {
  let r = 1250 + (THEME_DIFFICULTY[theme] ?? 0);
  if (!masterFound) r += 200;
  if (strongCount === 1) r += 100;
  if (gap < 9) r += 300; else if (gap < 12) r += 200; else if (gap < 16) r += 100; else if (gap > 30) r -= 250; else if (gap > 22) r -= 100;
  if (quickAgrees === false) r += 250;
  if (Math.abs(evalCp) < 40) r += 50; // a level position is harder to judge
  const rating = clampRating(r);
  return { rating, min: clampRating(rating - 400), max: clampRating(rating + 400) };
}

/** A position's rating moves with the answers, inside its range. */
export function positionDrift({ rating, player, result, min, max }) {
  const expected = 1 / (1 + 10 ** ((player - rating) / 400));
  const next = rating + 8 * ((1 - RESULTS[result]) - (1 - expected));
  return Math.round(Math.max(min, Math.min(max, next)));
}

// ---------------------------------------------------------------- the daily position

export const FIRST_DAY = '2026-12-22';
const DAY = 86_400_000;
const dayNumber = date => Math.floor(Date.parse(`${date}T00:00:00Z`) / DAY);
/** "Evaluate #N" for a date (1 on the first day). */
export const dailyNumber = date => Math.max(1, dayNumber(date) - dayNumber(FIRST_DAY) + 1);
export const addDays = (date, n) => new Date((dayNumber(date) + n) * DAY).toISOString().slice(0, 10);

/** The share text: no spoilers, only how it went. */
export function shareText({ number, score, judgeRight, mark, thinkMs, url }) {
  const mins = Math.floor((thinkMs || 0) / 60000), secs = Math.round(((thinkMs || 0) % 60000) / 1000);
  const time = `${mins}:${String(secs).padStart(2, '0')}`;
  const icon = { best: '★', excellent: '✓', good: '~', inaccuracy: '?!', mistake: '✗' }[mark] || '✗';
  return [`Evaluate #${number}: ${score}/100`, `Judgment ${judgeRight ? '✓' : '✗'}  Move ${icon}  ${time}`, url].filter(Boolean).join('\n');
}
