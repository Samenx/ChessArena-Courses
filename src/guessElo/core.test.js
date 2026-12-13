import test from 'node:test';
import assert from 'node:assert/strict';
import { BAND_IDS, addDays, bandForDate, blockOrder, clockOf, cleanGuess, dailyNumber, nextHop, outcomeOf, pointsFor, rejectReason, scoreGuess, verdictFor } from './core.js';

test('points: exact is 100, 400 off or more is 0', () => {
  assert.equal(pointsFor(1500, 1500), 100);
  assert.equal(pointsFor(1600, 1500), 75);
  assert.equal(pointsFor(1100, 1500), 0);
  assert.equal(pointsFor(3400, 400), 0);
});

test('verdicts follow the average miss', () => {
  assert.equal(verdictFor(0), 'spot_on');
  assert.equal(verdictFor(50), 'spot_on');
  assert.equal(verdictFor(51), 'close');
  assert.equal(verdictFor(150), 'close');
  assert.equal(verdictFor(300), 'not_bad');
  assert.equal(verdictFor(301), 'far_off');
  const s = scoreGuess({ white: 1500, black: 1400 }, { white: 1550, black: 1250 });
  assert.deepEqual(s, { score: 88 + 63, whiteMiss: 50, blackMiss: 150, verdict: 'close' });
});

test('guesses must be whole numbers in range', () => {
  assert.equal(cleanGuess(1500), 1500);
  assert.equal(cleanGuess('1525'), 1525);
  for (const bad of [99, 3401, 1500.5, 'x', null, undefined, NaN]) assert.equal(cleanGuess(bad), null);
});

test('every block of six days has every level once, and no level two days running', () => {
  for (let block = 3000; block < 3400; block++) assert.deepEqual([...blockOrder(block)].sort(), [...BAND_IDS].sort());
  let day = '2026-12-14', previous = bandForDate(addDays(day, -1));
  for (let i = 0; i < 2000; i++) {
    const band = bandForDate(day);
    assert.notEqual(band, previous, `${day} repeats ${band}`);
    previous = band;
    day = addDays(day, 1);
  }
});

test('the schedule is the same for a date every time, and numbers start at 1', () => {
  assert.equal(bandForDate('2027-03-01'), bandForDate('2027-03-01'));
  assert.equal(dailyNumber('2026-12-13'), 1);
  assert.equal(dailyNumber('2027-12-13'), 366);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

const game = (w, b, extra = {}) => ({ rules: 'chess', rated: true, time_class: 'blitz', pgn: '1. e4', uuid: 'u1', white: { rating: w, result: 'win', username: 'a' }, black: { rating: b, result: 'resigned', username: 'b' }, ...extra });

test('only standard rated blitz or rapid games inside the level qualify', () => {
  assert.equal(rejectReason(game(1400, 1500), 'club'), null);
  assert.equal(rejectReason(game(1250, 1500), 'club'), 'band');
  assert.equal(rejectReason(game(1300, 1699), 'club'), null);
  assert.equal(rejectReason(game(2500, 2950), 'master'), 'gap');
  assert.equal(rejectReason(game(1400, 1500, { rules: 'chess960' }), 'club'), 'variant');
  assert.equal(rejectReason(game(1400, 1500, { rated: false }), 'club'), 'unrated');
  assert.equal(rejectReason(game(1400, 1500, { time_class: 'bullet' }), 'club'), 'time_class');
  assert.equal(rejectReason(game(1400, 1500, { time_class: 'daily' }), 'club'), 'time_class');
  assert.equal(rejectReason({ ...game(1400, 1500), black: { rating: 1500, result: 'abandoned' } }, 'club'), 'result');
});

test('outcomes come from Chess.com result codes', () => {
  assert.deepEqual(outcomeOf('win', 'checkmated'), { result: '1-0', termination: 'checkmated' });
  assert.deepEqual(outcomeOf('timeout', 'win'), { result: '0-1', termination: 'timeout' });
  assert.deepEqual(outcomeOf('repetition', 'repetition'), { result: '1/2-1/2', termination: 'repetition' });
  assert.equal(outcomeOf('win', 'abandoned'), null);
});

test('the walk hops toward the level, never back to a visited player', () => {
  const games = [game(800, 1000, { white: { username: 'Low', rating: 800 }, black: { username: 'Mid', rating: 1000 } }), game(1000, 1200, { white: { username: 'Mid', rating: 1000 }, black: { username: 'High', rating: 1200 } })];
  assert.equal(nextHop(games, 'master', new Set(['mid']), () => 0), 'high');
  assert.equal(nextHop(games, 'beginner', new Set(['mid']), () => 0), 'low');
  assert.equal(nextHop([], 'club'), null);
});

test('clocks read as minutes plus increment', () => {
  assert.deepEqual(clockOf('180+2'), { base: 3, increment: 2 });
  assert.deepEqual(clockOf('600'), { base: 10, increment: 0 });
  assert.deepEqual(clockOf('90+30'), { base: 1.5, increment: 30 });
  assert.equal(clockOf('1/86400'), null);
});
