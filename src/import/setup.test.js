import test from 'node:test';
import assert from 'node:assert/strict';
import { looksLikeSetup, parseSetup } from './setup.js';
import { parseBookText } from './bookText.js';
import { TEMPLATE_HEADER } from './template.js';
import { createExerciseState, playExerciseMove } from '../chess/exercise.js';
import { fenAfter, makeGame, moveLabel } from '../lib/chess.js';

const book = body => `${TEMPLATE_HEADER}\n# BOOK: Test\nDESCRIPTION: A test book for set-up positions.\n## CHAPTER: One\n### LESSON: First\n${body}`;
const steps = result => result.chapters[0].lessons[0].steps;

test('set-ups place exactly the pieces written, in letters or words', () => {
  assert.deepEqual(parseSetup('Empty board'), { fen: '8/8/8/8/8/8/8/8 w - - 0 1' });
  assert.deepEqual(parseSetup('White: e4'), { fen: '8/8/8/8/4P3/8/8/8 w - - 0 1' });
  assert.deepEqual(parseSetup('White: Ke1, Qd1, e4; Black: Ke8, d5; Black to move'), { fen: '4k3/8/8/3p4/4P3/8/8/3QK3 b - - 0 1' });
  assert.deepEqual(parseSetup('White: King g1, Rook d1, Pawns f2 g2 h2; Black: King g8, Pawns f7 g7 h7'), { fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1' });
  assert.deepEqual(parseSetup('Setup: White: ♘f3 | Black: none'), { fen: '8/8/8/8/8/5N2/8/8 w - - 0 1' });
  assert.equal(parseSetup('Black: Nc6').fen.split(' ')[1], 'b', 'only Black has pieces, so Black moves');
  assert.ok(looksLikeSetup('White: e4') && looksLikeSetup('Empty board') && !looksLikeSetup('After 3...Bc5') && !looksLikeSetup('Start'));
});

test('set-up mistakes are explained', () => {
  assert.match(parseSetup('White: e1').error, /pawn cannot stand on e1/);
  assert.match(parseSetup('White: Ke1 Kd1').error, /more than one king/);
  assert.match(parseSetup('White: e4; Black: e4').error, /e4 is used twice/);
  assert.match(parseSetup('White: Xy9').error, /not a piece on a square/);
  assert.match(parseSetup('White: e4; White: d4').error, /listed twice/);
  const result = parseBookText(book('BOARD: White: Ke1, e8\nBad pawn.'));
  assert.equal(result.errors[0].line, 6);
  assert.match(result.errors[0].message, /pawn cannot stand on e8/);
});

test('boards, exercises and quizzes can use a set-up, with or without kings', () => {
  const result = parseBookText(book(`BOARD: Empty board
The board has 64 squares.
BOARD: White: e2
TITLE: The pawn
A single pawn.
EXERCISE:
POSITION: White: Nd4; Black: c6, e6
QUESTION: Take a pawn.
CORRECT MOVES:
- Nxe6: Yes.
- Nxc6: Also good.
WRONG MOVES:
- Nb5: That captures nothing.
QUIZ:
POSITION: White: Ke1, Bb5; Black: Ke8, Nc6
QUESTION: What is this?
OPTIONS:
A. A pin
B. A fork
CORRECT ANSWER: A`));
  assert.deepEqual(result.errors, []);
  const [empty, pawn, exercise, quiz] = steps(result);
  assert.equal(empty.fen, '8/8/8/8/8/8/8/8 w - - 0 1');
  assert.equal(pawn.fen, '8/8/8/8/8/8/4P3/8 w - - 0 1');
  assert.equal(pawn.title, 'The pawn');
  assert.equal(quiz.fen, '4k3/8/2n5/1B6/8/8/8/4K3 w - - 0 1');
  const data = exercise.exercise;
  assert.equal(playExerciseMove(data, createExerciseState(data), 'Nb5').error, 'That captures nothing.');
  assert.equal(playExerciseMove(data, createExerciseState(data), 'Nxe6').state.complete, true);
});

test('on a one-sided board the side with no pieces passes, so a lone piece can keep moving', () => {
  const result = parseBookText(book(`MOVES:
1. e4 2. e5 3. e6
START: White: e2
EXERCISE:
POSITION: White: Ra1
QUESTION: Reach h8 in two moves.
CORRECT MOVES: Ra8
LINE: 1. Ra8 2. Rh8`));
  assert.deepEqual(result.errors, []);
  const [line, exercise] = steps(result);
  assert.deepEqual(line.moves.map((m, i) => moveLabel(line.fen, i, m.san).text), ['1. e4', '2. e5', '3. e6']);
  assert.equal(fenAfter(line.fen, line.moves, 3).split(' ')[0], '8/8/4P3/8/8/8/8/8');
  const data = exercise.exercise;
  const first = playExerciseMove(data, createExerciseState(data), 'Ra8');
  assert.equal(first.state.complete, false);
  assert.equal(playExerciseMove(data, first.state, 'Rh8').state.complete, true);
  const game = makeGame('8/8/8/8/8/8/4P3/8 w - - 0 1');
  game.move('e4'); game.move('e5');
  assert.deepEqual(game.history(), ['e4', 'e5']);
  game.undo();
  assert.equal(game.fen().split(' ')[0], '8/8/8/8/4P3/8/8/8');
});

test('a knight against pawns without kings is not mistaken for a finished game', () => {
  const result = parseBookText(book('EXERCISE:\nPOSITION: White: Ne4; Black: d6\nCORRECT MOVES: Nxd6'));
  assert.deepEqual(result.errors, []);
});
