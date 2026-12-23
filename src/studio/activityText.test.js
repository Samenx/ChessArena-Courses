import test from 'node:test';
import assert from 'node:assert/strict';
import { describe } from './activityText.js';

test('activity rows read as plain sentences', () => {
  assert.equal(describe({ kind: 'lesson_complete', book: 'Italian', lesson: 'Intro' }), 'Finished “Intro” in “Italian”');
  assert.equal(describe({ kind: 'bot_game', detail: { bot: 'Jerome', result: 'loss', timeClass: 'blitz', moves: 40 } }), 'Lost to the bot Jerome (blitz) · 20 moves');
  assert.equal(describe({ kind: 'puzzle', detail: { result: 'win', rating: 1200, delta: 8 } }), 'Solved a puzzle rated 1200 (+8)');
  assert.equal(describe({ kind: 'gave_plan', detail: { admin: 'Sam', tier: 'premium', days: 30 } }), 'Sam gave them Premium for 30 days, free');
  assert.equal(describe({ kind: 'something_new' }), 'something new');
});
