import test from 'node:test';
import assert from 'node:assert/strict';
import { controlOf, fenAfterLine, terrainOf } from './terrain.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

test('control: White holds its own half, Black the other', () => {
  const field = controlOf(START);
  const at = (f, r) => field.find(p => p.x === f + 0.5 && p.y === 8 - r + 0.5).v; // file index, rank 1–8
  assert.ok(at(4, 3) > 0, 'e3 is White’s');
  assert.ok(at(4, 6) < 0, 'e6 is Black’s');
  assert.equal(at(4, 4), 0, 'e4 is no one’s yet');
});

test('the map has a front line and rings on both sides, turned round for Black', () => {
  const white = terrainOf(START);
  const sides = new Set(white.lines.map(l => l.side));
  assert.deepEqual([...sides].sort(), ['b', 'front', 'w']);
  assert.ok(white.lines.every(l => /^M[-\d.]+ [-\d.]+L/.test(l.d)));
  const lopsided = 'r1bq1rk1/pp2bppp/2n1pn2/3p4/2PP4/2N2N2/PP2BPPP/R2QKB1R w KQ - 0 9';
  const front = o => terrainOf(lopsided, { orientation: o }).lines.find(l => l.side === 'front').d;
  assert.notEqual(front('black'), front('white'));
});

test('a bad position draws nothing instead of failing', () => {
  assert.deepEqual(terrainOf('not a fen'), { lines: [] });
});

test('the position after a line stops at a bad move', () => {
  assert.equal(fenAfterLine(START, ['e2e4', 'e7e5', 'zzzz', 'g1f3'], 4).split(' ')[0], 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR');
});
