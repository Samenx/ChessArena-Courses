import test from 'node:test';
import assert from 'node:assert/strict';
import { playRule } from './routes.js';
import { stronger } from './review.js';
import { tierAtLeast } from '../../src/bots/plans.js';
import { estimateMinutes } from '../../src/bots/eta.js';

const pro = { tier: 'pro' }, premium = { tier: 'premium' };

test('who can play which bot', () => {
  const rule = over => playRule({ tier: 'fast', isOwner: true, isAdmin: false, freePick: true, subscription: null, ...over });
  assert.equal(rule({}).canPlay, true, 'the free Fast bot');
  assert.deepEqual(rule({ freePick: false }), { canPlay: false, lockReason: 'extra_bot' }, 'a second Fast bot without a subscription');
  assert.equal(rule({ freePick: false, subscription: pro }).canPlay, true);
  assert.equal(rule({ isOwner: false, freePick: false }).canPlay, true, 'shared Fast bots are free');
  assert.deepEqual(rule({ tier: 'deep' }), { canPlay: false, lockReason: 'pro' });
  assert.equal(rule({ tier: 'deep', subscription: pro }).canPlay, true);
  assert.deepEqual(rule({ tier: 'master', subscription: pro }), { canPlay: false, lockReason: 'premium' });
  assert.equal(rule({ tier: 'master', subscription: premium }).canPlay, true);
  assert.equal(rule({ tier: 'master', isAdmin: true }).canPlay, true);
});

test('Premium includes Pro', () => {
  assert.equal(tierAtLeast(premium, 'pro'), true);
  assert.equal(tierAtLeast(pro, 'premium'), false);
  assert.equal(tierAtLeast(null, 'pro'), false);
  assert.equal(tierAtLeast({}, 'pro'), true, 'subscriptions from before tiers are Pro');
});

test('a stored review is only replaced by a stronger one', () => {
  assert.equal(stronger({ engine: 'sf19', depth: 20 }, { engine: 'sf19-lite', depth: 16 }), true);
  assert.equal(stronger({ engine: 'sf19-lite', depth: 16 }, { engine: 'sf19', depth: 20 }), false);
  assert.equal(stronger({ engine: 'sf19-lite', depth: 16 }, { depth: 14 }), true, 'older reviews were Lite at depth 14');
  assert.equal(stronger({ engine: 'sf19-lite', depth: 14 }, { depth: 14 }), false);
  assert.equal(stronger({ engine: 'sf19', depth: 20 }, null), true);
});

test('build time estimates', () => {
  assert.ok(estimateMinutes('fast', { engines: 7 }) <= 1, 'Fast on a laptop: about a minute');
  // deeper analysis for In-depth (12/14) and Master (13/16): longer builds, measured on a laptop core
  assert.ok(estimateMinutes('deep', { engines: 4, mobile: true }) <= 12, 'In-depth on a phone: about 11 minutes');
  assert.ok(estimateMinutes('master', { engines: 7 }) <= 20, 'Master on a laptop: about 20 minutes');
  assert.ok(estimateMinutes('master', { engines: 4, mobile: true }) <= 90, 'Master on a phone: about an hour and a half');
});

import { decisionsProblem } from './analysis.js';

test('positions from long games are valid: classical and daily clocks run past 17 minutes', () => {
  const d = clockMs => ({ gameId: 'g1', ply: 0, fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', posKey: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -', structKey: 's', materialKey: 'm', uci: 'e2e4', san: 'e4', phase: 'opening', split: 'train', timeClass: 'daily', clockMs, context: {}, tags: [] });
  const ids = new Set(['g1']);
  assert.equal(decisionsProblem([d(1_800_000)], ids), null, 'a 30-minute rapid clock');
  assert.equal(decisionsProblem([d(259_200_000)], ids), null, 'a 3-day daily clock');
  assert.equal(decisionsProblem([d(null)], ids), null);
  assert.equal(decisionsProblem([d(-5)], ids), 'A position is not valid.');
  assert.equal(decisionsProblem([d(1.5)], ids), 'A position is not valid.');
});
