import test from 'node:test';
import assert from 'node:assert/strict';
import { streakStats, weekDays } from './streak.js';

test('current streak counts back from today, or from yesterday if today is not done yet', () => {
  const dates = ['2026-03-01', '2026-03-02', '2026-03-03', '2026-03-05', '2026-03-06'];
  assert.deepEqual(streakStats(dates, '2026-03-06'), { current: 2, longest: 3, studiedToday: true });
  assert.deepEqual(streakStats(dates, '2026-03-07'), { current: 2, longest: 3, studiedToday: false });
  assert.deepEqual(streakStats(dates, '2026-03-08'), { current: 0, longest: 3, studiedToday: false });
  assert.deepEqual(streakStats([], '2026-03-08'), { current: 0, longest: 0, studiedToday: false });
});

test('streaks cross month ends', () => {
  assert.equal(streakStats(['2026-02-27', '2026-02-28', '2026-03-01'], '2026-03-01').current, 3);
});

test('week runs Monday to Sunday', () => {
  const week = weekDays(['2026-03-02', '2026-03-04'], '2026-03-04'); // a Wednesday
  assert.equal(week[0].date, '2026-03-02');
  assert.equal(week[6].date, '2026-03-08');
  assert.deepEqual(week.map(day => day.studied), [true, false, true, false, false, false, false]);
  assert.equal(week[3].future, true);
});
