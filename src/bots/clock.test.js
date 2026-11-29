import test from 'node:test';
import assert from 'node:assert/strict';
import { chargeMove, clockFor, formatClock, liveClock } from './clock.js';

test('presets', () => {
  assert.deepEqual(clockFor('3+2'), { initial: 180_000, increment: 2000 });
  assert.equal(clockFor('none'), null);
  assert.equal(clockFor('nonsense'), null);
});

test('a move in time is charged and gets the increment', () => {
  assert.deepEqual(chargeMove({ white: 60_000, black: 60_000, increment: 2000 }, 'w', 10_000), { white: 52_000, black: 60_000, flagged: false });
  assert.deepEqual(chargeMove({ white: 60_000, black: 5000, increment: 0 }, 'b', 6000), { white: 60_000, black: 0, flagged: true });
});

test('live clock counts down only the side to move', () => {
  const now = Date.parse('2026-01-01T00:00:10Z');
  assert.deepEqual(liveClock({ white: 60_000, black: 60_000, turnStartedAt: '2026-01-01T00:00:00Z' }, 'b', now), { white: 60_000, black: 50_000 });
});

test('format', () => {
  assert.equal(formatClock(245_000), '4:05');
  assert.equal(formatClock(9_400), '0:09.4');
  assert.equal(formatClock(0), '0:00.0');
  assert.equal(formatClock(60_000), '1:00');
});
