import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FIRST_DAY, LIVE_QUALITY, addDays, dailyNumber, gradeMove, judgeLines, judgmentOf, judgmentPoints, positionDrift, positionRating,
  qualityScore, ratingResult, recordTheme, rightMoves, scoreAnswer, shareText, speedPoints, statusFor, weakestTheme, whiteCp,
} from './core.js';

test('judgment stops follow the score from White', () => {
  assert.equal(judgmentOf(0), 0);
  assert.equal(judgmentOf(60), 1);
  assert.equal(judgmentOf(150), 2);
  assert.equal(judgmentOf(400), 3);
  assert.equal(judgmentOf(-60), -1);
  assert.equal(judgmentOf(-400), -3);
  assert.equal(whiteCp(80, 'b'), -80);
});

test('judgment points: right 30, one stop off 15, further 0', () => {
  assert.equal(judgmentPoints(1, 1), 30);
  assert.equal(judgmentPoints(0, 1), 15);
  assert.equal(judgmentPoints(-1, 1), 0);
});

const LINES = [{ move: 'a1a2', cp: 60 }, { move: 'b1b2', cp: 55 }, { move: 'c1c2', cp: -120 }];

test('moves are graded from the stored lines', () => {
  assert.equal(gradeMove(LINES, 'a1a2').mark, 'best');
  assert.equal(gradeMove(LINES, 'b1b2').mark, 'excellent');
  assert.equal(gradeMove(LINES, 'c1c2').mark, 'mistake');
  assert.deepEqual(rightMoves(LINES), ['a1a2', 'b1b2']);
});

test('a move the engine did not list never does better than a clear miss', () => {
  const close = [{ move: 'a1a2', cp: 50 }, { move: 'b1b2', cp: 48 }, { move: 'c1c2', cp: 46 }];
  const grade = gradeMove(close, 'h1h2');
  assert.equal(grade.known, false);
  assert.ok(['inaccuracy', 'mistake'].includes(grade.mark));
  assert.equal(gradeMove([], 'a1a2').mark, 'mistake');
});

test('speed points only for a right move, full within a minute, none after five', () => {
  assert.equal(speedPoints('best', 30_000), 10);
  assert.equal(speedPoints('best', 180_000), 5);
  assert.equal(speedPoints('excellent', 400_000), 0);
  assert.equal(speedPoints('good', 1_000), 0);
});

test('the score adds judgment, move and speed', () => {
  assert.deepEqual(scoreAnswer({ judgment: 1, truth: 1, mark: 'best', thinkMs: 10_000 }), { judge: 30, move: 70, speed: 10, total: 110 });
  assert.equal(scoreAnswer({ judgment: -3, truth: 1, mark: 'mistake', thinkMs: 10_000 }).total, 0);
  assert.equal(ratingResult('excellent'), 'win');
  assert.equal(ratingResult('good'), 'draw');
  assert.equal(ratingResult('inaccuracy'), 'loss');
});

test('the skill map counts per theme and names the weakest', () => {
  let themes = {};
  for (let i = 0; i < 3; i++) themes = recordTheme(themes, 'outpost', true);
  for (let i = 0; i < 3; i++) themes = recordTheme(themes, 'prophylaxis', i === 0);
  themes = recordTheme(themes, 'space', false);
  assert.deepEqual(themes.outpost, { seen: 3, found: 3 });
  assert.equal(weakestTheme(themes), 'prophylaxis');
  assert.equal(weakestTheme({ space: { seen: 1, found: 0 } }), null);
});

test('only one clearly best quiet move makes a position', () => {
  const quiet = { capture: false, check: false, promotion: false };
  assert.equal(judgeLines(LINES.slice(0, 2), quiet).ok, false);
  assert.equal(judgeLines(LINES, { ...quiet, capture: true }).reason, 'the best move is forcing');
  assert.equal(judgeLines([{ move: 'a', cp: 400 }, { move: 'b', cp: 0 }, { move: 'c', cp: 0 }], quiet).reason, 'already decided');
  assert.equal(judgeLines([{ move: 'a', cp: 50 }, { move: 'b', cp: 48 }, { move: 'c', cp: 47 }, { move: 'd', cp: -100 }], quiet).reason, 'several moves are as good');
  assert.equal(judgeLines([{ move: 'a', cp: 50 }, { move: 'b', cp: 30 }, { move: 'c', cp: 20 }], quiet).ok, false);
  const ok = judgeLines([{ move: 'a', cp: 80 }, { move: 'b', cp: -40 }, { move: 'c', cp: -60 }], quiet);
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.strong, ['a']);
});

test('quality: no named idea or a material swing is never published', () => {
  const good = { confidence: 0.9, lasts: true, swing: 0, human: true, gap: 15, theme: 'outpost' };
  assert.ok(qualityScore(good) >= LIVE_QUALITY);
  assert.equal(statusFor(qualityScore(good)), 'live');
  assert.equal(qualityScore({ ...good, theme: 'improve' }), 0);
  assert.equal(qualityScore({ ...good, swing: 2 }), 0);
  assert.equal(statusFor(qualityScore({ ...good, lasts: false, human: false })), null);
});

test('position ratings stay in their range', () => {
  const r = positionRating({ gap: 8, theme: 'prophylaxis', masterFound: false, strongCount: 1 });
  assert.ok(r.min < r.rating && r.rating < r.max);
  const up = positionDrift({ rating: r.rating, player: r.rating, result: 'loss', min: r.min, max: r.max });
  const down = positionDrift({ rating: r.rating, player: r.rating, result: 'win', min: r.min, max: r.max });
  assert.ok(up > r.rating && down < r.rating);
  assert.equal(positionDrift({ rating: r.max, player: 100, result: 'loss', min: r.min, max: r.max }), r.max);
});

test('daily numbers and the share text without spoilers', () => {
  assert.equal(dailyNumber(FIRST_DAY), 1);
  assert.equal(dailyNumber(addDays(FIRST_DAY, 9)), 10);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  const text = shareText({ number: 3, score: 85, judgeRight: true, mark: 'best', thinkMs: 102_000, url: 'https://example.test/evaluate' });
  assert.match(text, /Evaluate #3: 85\/100/);
  assert.match(text, /1:42/);
  assert.doesNotMatch(text, /[a-h][1-8]/);
});

test('position ratings spread from easy to hard', () => {
  const easy = positionRating({ gap: 35, theme: 'open_file', masterFound: true, strongCount: 2, quickAgrees: true, evalCp: 150 });
  const hard = positionRating({ gap: 8, theme: 'prophylaxis', masterFound: false, strongCount: 1, quickAgrees: false, evalCp: 10 });
  assert.ok(easy.rating <= 1000, `easy ${easy.rating}`);
  assert.ok(hard.rating >= 2300, `hard ${hard.rating}`);
});
