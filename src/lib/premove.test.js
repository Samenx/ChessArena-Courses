import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { premoveTargets } from './premove.js';

const START = new Chess().fen();
const has = (fen, from, to) => premoveTargets(fen, from).includes(to);

test('pieces behind their own pawns do not jump over them, but may recapture on them', () => {
  assert.deepEqual(premoveTargets(START, 'a1').sort(), ['a2', 'b1']);
  assert.deepEqual(premoveTargets(START, 'g1').sort(), ['e2', 'f3', 'h3']);
  assert.deepEqual(premoveTargets(START, 'e5'), []);
});

test('pawns: one or two forward, and captures onto empty squares', () => {
  assert.deepEqual(premoveTargets(START, 'e2').sort(), ['d3', 'e3', 'e4', 'f3']);
  assert.deepEqual(premoveTargets(START, 'a7').sort(), ['a5', 'a6', 'b6']);
  const fen = '4k3/8/8/8/4p3/4P3/8/4K3 w - - 0 1';
  assert.ok(has(fen, 'e3', 'e4'), 'the enemy pawn in front may be gone');
  assert.ok(!has('4k3/8/8/8/4N3/4P3/8/4K3 b - - 0 1', 'e3', 'e4'), 'our own piece in front stays');
  assert.ok(!has('4k3/8/8/4P3/8/8/8/4K3 b - - 0 1', 'e5', 'e7'), 'two squares only from the start');
});

test('enemy pieces in the way may move, so lines go through them', () => {
  assert.ok(has('4k3/8/8/8/r7/8/8/R3K3 b Q - 0 1', 'a1', 'a8'));
});

test('castling needs the right to castle and no own piece between', () => {
  const open = 'r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1';
  assert.ok(has(open, 'e1', 'g1') && has(open, 'e1', 'c1') && has(open, 'e8', 'g8') && has(open, 'e8', 'c8'));
  assert.ok(!has(open.replace('KQkq', 'kq'), 'e1', 'g1'));
  assert.ok(!has('4k3/8/8/8/8/8/8/4KB1R b K - 0 1', 'e1', 'g1'));
});

test('no legal answer is ever missing: every move after every reply was offered as a premove', () => {
  // The one exception: an en passant capture removes a pawn without standing on its square.
  let seed = 7;
  const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  let checked = 0;
  for (let game = 0; game < 4; game++) {
    const chess = new Chess();
    for (let ply = 0; ply < 90 && !chess.isGameOver(); ply++) {
      if (ply % 7 === 3) {
        const fen = chess.fen(), offered = {};
        for (const reply of chess.moves({ verbose: true })) {
          if (reply.flags.includes('e')) continue;
          for (const m of new Chess(reply.after).moves({ verbose: true })) {
            offered[m.from] ||= new Set(premoveTargets(fen, m.from));
            assert.ok(offered[m.from].has(m.to), `${fen}: ${reply.san} ${m.san}`);
            checked++;
          }
        }
      }
      const moves = chess.moves();
      chess.move(moves[Math.floor(random() * moves.length)]);
    }
  }
  assert.ok(checked > 10_000);
});
