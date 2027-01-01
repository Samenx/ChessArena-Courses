import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { answerTo, LINE, PIN, START } from './trial.js';

test('the position on the Teach page: one right move, an answer to every other one, and mate at the end', () => {
  const game = new Chess(START);
  assert.equal(game.turn(), 'w');
  assert.equal(game.get(PIN[0].from).type, 'b');
  const answers = game.moves({ verbose: true }).map(move => [move.san, answerTo(move.from, move.to)]);
  assert.deepEqual(answers.filter(([, a]) => a.right).map(([san]) => san), ['Nxe5']);
  assert.ok(answers.every(([, a]) => a.right || a.note));
  assert.equal(answerTo('a1', 'a5'), null);
  assert.ok(new Chess(LINE.at(-1).fen).isCheckmate());
  // "this wins a pawn" for 5. Bxf7+ is true: 5... Kxf7 6. Ng5+ and the queen takes the bishop
  const pawn = new Chess(START);
  for (const san of ['Bxf7+', 'Kxf7', 'Ng5+', 'Ke8', 'Qxg4']) pawn.move(san);
});
