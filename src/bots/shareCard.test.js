import test from 'node:test';
import assert from 'node:assert/strict';
import { cardText, piecesOf } from './shareCard.js';
import { shouldAskRating } from '../app/moments.js';

test('the result card says who won, in moves', () => {
  assert.equal(cardText({ result: 'win', botName: 'Hikaru', moves: 29 }), 'I beat Hikaru in 29 moves');
  assert.equal(cardText({ result: 'loss', botName: 'Hikaru', moves: 41 }), 'Hikaru beat me in 41 moves');
  assert.equal(cardText({ result: 'draw', botName: 'Hikaru', moves: 60 }), 'I drew with Hikaru in 60 moves');
});

test('pieces are read from the FEN with rank 8 first', () => {
  const start = piecesOf('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  assert.equal(start.length, 32);
  assert.deepEqual(start[0], { type: 'bR', file: 0, rank: 0 });
  assert.deepEqual(start.find(p => p.type === 'wK'), { type: 'wK', file: 4, rank: 7 });
});

test('the Play rating is asked only after a few days and good moments, then rests 60 days', () => {
  const day = 86_400_000;
  const now = Date.parse('2026-12-13T12:00:00Z');
  assert.equal(shouldAskRating({ first: now - 1 * day, moments: 9 }, now), false); // too new
  assert.equal(shouldAskRating({ first: now - 5 * day, moments: 2 }, now), false); // too few moments
  assert.equal(shouldAskRating({ first: now - 5 * day, moments: 3 }, now), true);
  assert.equal(shouldAskRating({ first: now - 90 * day, moments: 9, asked: now - 10 * day }, now), false);
  assert.equal(shouldAskRating({ first: now - 90 * day, moments: 9, asked: now - 61 * day }, now), true);
  assert.equal(shouldAskRating({ first: now - 90 * day, moments: 9, done: true }, now), false);
  assert.equal(shouldAskRating({}, now), false);
});
