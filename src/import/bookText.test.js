import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBookText, normalizeSan } from './bookText.js';
import { EXAMPLE_TEXT, TEMPLATE_TEXT, TEMPLATE_HEADER } from './template.js';
import { createExerciseState, playExerciseMove } from '../chess/exercise.js';
import { gradeQuiz } from '../courses/quiz.js';
import { stepIssues } from '../courses/steps.js';

const book = body => `${TEMPLATE_HEADER}\n# BOOK: Test\nAUTHOR: A\nDESCRIPTION: A test book for the importer.\n## CHAPTER: One\n### LESSON: First\n${body}`;
const lessonSteps = result => result.chapters[0].lessons[0].steps;

test('the official template and the complete example import without errors', () => {
  for (const text of [TEMPLATE_TEXT, EXAMPLE_TEXT]) {
    const result = parseBookText(text);
    assert.deepEqual(result.errors, [], JSON.stringify(result.errors, null, 1));
  }
  const example = parseBookText(EXAMPLE_TEXT);
  assert.equal(example.book.title, 'Understanding the Italian Game');
  assert.equal(example.book.objectives.length, 3);
  assert.equal(example.stats.chapters, 2);
  assert.equal(example.stats.lessons, 2);
  assert.equal(example.stats.quizzes, 2);
  assert.equal(example.stats.exercises, 3);
  for (const step of example.chapters.flatMap(c => c.lessons.flatMap(l => l.steps))) {
    assert.deepEqual(stepIssues(step), [], `${step.type} ${step.title}`);
  }
});

test('moves become a playable line, with comments as move notes and variations as extra lines', () => {
  const result = parseBookText(book('MOVES:\n1. e4 e5 2. Nf3 {Develops.} Nc6 (2... d6 {Philidor.} 3. d4) 3. Bc4\nPLAYER: White'));
  assert.deepEqual(result.errors, []);
  const [main, variation] = lessonSteps(result);
  assert.equal(main.type, 'line');
  assert.deepEqual(main.moves.map(m => m.san), ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']);
  assert.equal(main.moves[2].explanation, 'Develops.');
  assert.equal(variation.type, 'line');
  assert.match(variation.title, /2\.\.\.d6 instead of 2\.\.\.Nc6/);
  assert.deepEqual(variation.moves.map(m => m.san), ['d6', 'd4']);
  assert.match(variation.fen, /^rnbqkbnr\/pppp1ppp\/8\/4p3\/4P3\/5N2/);
});

test('an exercise position is reconstructed from an earlier move reference', () => {
  const result = parseBookText(book(`MOVES:
1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5
EXERCISE:
POSITION: After 3...Bc5
QUESTION: What now?
CORRECT MOVES:
- c3: Excellent!
- O-O: Also fine.
WRONG MOVES:
- Ng5: Too early.
WRONG FEEDBACK: Think about the centre.
LINE: 4. c3 Nf6 {Hits e4.} 5. d4
RETRY: Reveal the answer after 2 tries
CONTINUE:
Next we look at d4.`));
  assert.deepEqual(result.errors, []);
  const steps = lessonSteps(result);
  const exercise = steps.find(s => s.type === 'exercise');
  assert.equal(exercise.exercise.startingFen, 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4');
  assert.equal(exercise.exercise.revealAfter, 2);
  assert.equal(steps.at(-1).type, 'text');
  const data = exercise.exercise;
  let state = createExerciseState(data);
  const wrong = playExerciseMove(data, state, 'Ng5');
  assert.equal(wrong.error, 'Too early.');
  const other = playExerciseMove(data, state, 'a3');
  assert.equal(other.error, 'Think about the centre.');
  const first = playExerciseMove(data, state, 'c3');
  assert.equal(first.state.history[1].san, 'Nf6');
  assert.equal(first.state.history[1].explanation, 'Hits e4.');
  state = playExerciseMove(data, first.state, 'd4').state;
  assert.equal(state.complete, true);
  assert.equal(playExerciseMove(data, createExerciseState(data), 'O-O').state.complete, true);
});

test('positions can be written as a full sequence, Start, or FEN', () => {
  const result = parseBookText(book(`BOARD: After 1. e4 e5 2. Nf3
White attacks e5.
BOARD: Start
The starting position.
BOARD: 8/4P3/8/8/8/8/k7/4K3 w - - 0 1
Promote!`));
  assert.deepEqual(result.errors, []);
  const [a, b, c] = lessonSteps(result);
  assert.equal(a.fen, 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2');
  assert.match(b.fen, /^rnbqkbnr\/pppppppp/);
  assert.equal(c.explanation, 'Promote!');
});

test('illegal, ambiguous and mis-numbered moves are reported with their line', () => {
  const illegal = parseBookText(book('MOVES:\n1. e4 e5 2. Ke3'));
  assert.equal(illegal.errors.length, 1);
  assert.equal(illegal.errors[0].line, 8);
  assert.match(illegal.errors[0].message, /“Ke3” is not a legal move for White.*after 1\.\.\.e5/);
  assert.match(illegal.errors[0].where, /Lesson 1 “First”/);
  const ambiguous = parseBookText(book('BOARD: 4k3/8/8/8/8/8/8/1N2KN2 w - - 0 1\nTwo knights.\nEXERCISE:\nPOSITION: 4k3/8/8/8/8/8/8/1N2KN2 w - - 0 1\nCORRECT MOVES: Nd2'));
  assert.match(ambiguous.errors[0].message, /ambiguous: Nbd2 or Nfd2/);
  const numbering = parseBookText(book('MOVES:\n1. e4 e5 3. Nf3'));
  assert.match(numbering.errors[0].message, /says 3\. but it is White’s move 2/);
});

test('unclear position references ask the author instead of guessing', () => {
  const twice = parseBookText(book('MOVES:\n1. e4 e5 2. Nf3\nMOVES:\n1. d4 d5 2. Nf3\nBOARD: After Nf3\nWhich one?'));
  assert.match(twice.errors[0].message, /matches 2 different positions/);
  const missing = parseBookText(book('BOARD: After 7...Qxd4\nNothing before.'));
  assert.match(missing.errors[0].message, /was not found in an earlier MOVES block/);
});

test('quizzes support lettered options, several correct answers and per-option feedback', () => {
  const result = parseBookText(book(`QUIZ:
QUESTION: Pick the good ones.
OPTIONS:
A. Develop
B. Move the queen early
C. Castle
CORRECT ANSWER: A, C
EXPLANATION: Right.
OPTION FEEDBACK:
- B: The queen gets chased.`));
  assert.deepEqual(result.errors, []);
  const quiz = lessonSteps(result)[0];
  assert.deepEqual(quiz.correct, ['a', 'c']);
  assert.deepEqual(gradeQuiz(quiz, ['a', 'c']), { correct: true, feedback: 'Right.' });
  assert.equal(gradeQuiz(quiz, ['b']).feedback, 'The queen gets chased.');
});

test('structure and labelling problems are reported, never dropped', () => {
  const stray = parseBookText(`${TEMPLATE_HEADER}\n# BOOK: X\n## CHAPTER: C\nSome orphan text\n### LESSON: L\nTEXT: hi\nNOTE: something`);
  const messages = stray.errors.map(e => e.message).join('\n');
  assert.match(messages, /not part of any lesson/);
  assert.match(messages, /Unknown label “NOTE:”/);
  const empty = parseBookText(`${TEMPLATE_HEADER}\n# BOOK: X\n## CHAPTER: C\n### LESSON: L`);
  assert.match(empty.errors[0].message, /has no content/);
  const version = parseBookText('TEMPLATE: Chess Arena Book Template 2.0\n# BOOK: X');
  assert.match(version.errors[0].message, /version 2\.0/);
  const quiz = parseBookText(book('QUIZ:\nQUESTION: ?\nOPTIONS:\nA. x\nB. y\nCORRECT ANSWER: D'));
  assert.match(quiz.errors[0].message, /“D” is not one of the options/);
});

test('notation clean-up handles castling with zeros, figurines, annotations and promotion', () => {
  assert.equal(normalizeSan('0-0'), 'O-O');
  assert.equal(normalizeSan('0-0-0+'), 'O-O-O+');
  assert.equal(normalizeSan('♘f3!?'), 'Nf3');
  assert.equal(normalizeSan('e8Q'), 'e8=Q');
  assert.equal(normalizeSan('exd6e.p.'), 'exd6');
});

test('large books import completely', () => {
  const lessons = Array.from({ length: 120 }, (_, i) => `### LESSON: Lesson ${i + 1}\nMOVES:\n1. e4 e5 2. Nf3 Nc6\nEXERCISE:\nPOSITION: After 2...Nc6\nCORRECT MOVES: Bc4, Bb5\nQUIZ:\nQUESTION: Q${i}?\nOPTIONS:\nA. yes\nB. no\nCORRECT ANSWER: A`).join('\n');
  const result = parseBookText(`${TEMPLATE_HEADER}\n# BOOK: Big\nDESCRIPTION: A very large generated book.\n## CHAPTER: All\n${lessons}`);
  assert.deepEqual(result.errors, []);
  assert.equal(result.stats.lessons, 120);
  assert.equal(result.stats.steps, 360);
});

test('a TITLE after a step’s text names the next step, and one-line labels keep only their line', () => {
  const result = parseBookText(book('TEXT:\nIntro words.\nTITLE: The main line\nMOVES:\n1. e4 e5\nBOARD: After 1...e5\nTITLE: Black replies\nBoth sides claim the centre.'));
  assert.deepEqual(result.errors, []);
  const [text, line, board] = lessonSteps(result);
  assert.equal(text.title, '');
  assert.equal(line.title, 'The main line');
  assert.equal(board.title, 'Black replies');
  assert.equal(board.explanation, 'Both sides claim the centre.');
});

test('one illegal move is reported once, and later references point back to it', () => {
  const result = parseBookText(book('MOVES:\n1. e4 e5 2. Nf3 Nf5 3. Bc4\nBOARD: After 1...e5\nFine.\nBOARD: After 3. Bc4\nBroken.'));
  assert.equal(result.errors.length, 2);
  assert.match(result.errors[0].message, /“Nf5” is not a legal move for Black/);
  assert.match(result.errors[1].message, /error on line 8 stops early/);
});

test('a set-up can say who moves, and only the side not to move may not be in check', () => {
  const ok = parseBookText(book('BOARD: White: Kg1, Re1, Qe7; Black: Kg8, f7, g7, h7, Re8; Black to move\nBlack is in check.\nEXERCISE:\nPOSITION: White: Kg1, Rd1; Black: Kh8, Ra2, g7, h7; Black to move\nQUESTION: Black plays.\nCORRECT MOVES: Ra1'));
  assert.deepEqual(ok.errors, []);
  const [board, exercise] = lessonSteps(ok);
  assert.match(board.fen, / b /);
  assert.match(exercise.exercise.startingFen, / b /);
  const bad = parseBookText(book('BOARD: White: Kg1, Re8; Black: Kg8, f7, g7, h7\nWhite to move with Black in check.'));
  assert.match(bad.errors[0].message, /side not to move is in check/);
});

test('POSITION: Board above reuses the last BOARD of the lesson', () => {
  const result = parseBookText(book('BOARD: White: Kg1, Rd1; Black: Kh8, g7, h7; White to move\nStudy this.\nEXERCISE:\nPOSITION: Board above\nQUESTION: Mate in one.\nCORRECT MOVES: Rd8#'));
  assert.deepEqual(result.errors, []);
  const [board, exercise] = lessonSteps(result);
  assert.equal(exercise.exercise.startingFen, board.fen);

  const missing = parseBookText(book('EXERCISE:\nPOSITION: Board above\nQUESTION: ?\nCORRECT MOVES: e4'));
  assert.match(missing.errors[0].message, /needs a BOARD earlier in this lesson/);
  const broken = parseBookText(book('BOARD: White: Kg1, Re8; Black: Kg8\nBad.\nEXERCISE:\nPOSITION: Board above\nQUESTION: ?\nCORRECT MOVES: Kf2'));
  assert.equal(broken.errors.length, 2);
  assert.match(broken.errors[1].message, /BOARD on line \d+, which has an error/);
});

test('the downloaded template explains every label on its own', async () => {
  const { STEP_LABELS, STRUCTURE_LABELS, BOOK_LABELS, LESSON_LABELS, LABEL_ALIASES } = await import('./template.js');
  const notes = TEMPLATE_TEXT.split('\n').filter(l => l.startsWith('%%')).join('\n');
  const labels = [...Object.keys(STEP_LABELS), ...Object.values(STEP_LABELS).flat(), ...STRUCTURE_LABELS, ...BOOK_LABELS, ...LESSON_LABELS, ...Object.keys(LABEL_ALIASES)];
  for (const label of new Set(labels)) assert.ok(notes.includes(`${label}:`), `${label}: is not explained in the template`);
  for (const phrase of ['Black to move', 'Board above', 'Empty board', 'Leave it out']) assert.ok(notes.includes(phrase), phrase);
});

test('ARROWS and CIRCLES draw on a BOARD, and on a MOVES block before the first move', () => {
  const result = parseBookText(book('BOARD: Start\nARROWS: e2-e4, g1-f3 red\nCIRCLES: e4, f7 BLUE\nLook.\nMOVES:\n1. e4 e5\nARROWS: d2-d4 yellow'));
  assert.deepEqual(result.errors, []);
  const [board, line] = lessonSteps(result);
  assert.deepEqual(board.arrows, [{ from: 'e2', to: 'e4', color: 'green' }, { from: 'g1', to: 'f3', color: 'red' }]);
  assert.deepEqual(board.circles, [{ square: 'e4', color: 'green' }, { square: 'f7', color: 'blue' }]);
  assert.equal(board.explanation, 'Look.');
  assert.deepEqual(line.arrows, [{ from: 'd2', to: 'd4', color: 'yellow' }]);
  assert.equal(line.circles, undefined);
});

test('[%cal] and [%csl] in a move comment draw after that move and are removed from the note', () => {
  const result = parseBookText(book('MOVES:\n{[%csl Ge4]} 1. e4 {Centre. [%cal Gd1h5,Rf1c4] [%csl Rf7]} e5 2. Nf3 (2. Qh5 {[%cal Yh5f7]}) Nc6'));
  assert.deepEqual(result.errors, []);
  const [line, variation] = lessonSteps(result);
  assert.deepEqual(line.circles, [{ square: 'e4', color: 'green' }]);
  assert.equal(line.moves[0].explanation, 'Centre.');
  assert.deepEqual(line.moves[0].arrows, [{ from: 'd1', to: 'h5', color: 'green' }, { from: 'f1', to: 'c4', color: 'red' }]);
  assert.deepEqual(line.moves[0].circles, [{ square: 'f7', color: 'red' }]);
  assert.equal(line.moves[1].arrows, undefined);
  assert.deepEqual(variation.moves[0].arrows, [{ from: 'h5', to: 'f7', color: 'yellow' }]);
});

test('a bad arrow, circle or colour is an error on its line', () => {
  const result = parseBookText(book('BOARD: Start\nARROWS: e2-e9\nCIRCLES: e4 pink\nMOVES:\n1. e4 {[%cal Xe2e4]}'));
  assert.equal(result.errors.length, 3);
  assert.match(result.errors[0].message, /not an arrow/);
  assert.match(result.errors[1].message, /not a drawing colour/);
  assert.match(result.errors[2].message, /\[%cal\]/);
  assert.deepEqual(result.errors.map(e => e.line), [8, 9, 11]);
});

test('files written with template 1.1 still import', () => {
  const result = parseBookText(book('TEXT: Hello.').replace(TEMPLATE_HEADER, 'TEMPLATE: Chess Arena Book Template 1.1'));
  assert.deepEqual(result.errors, []);
});

test('a quiz that points at a board without a POSITION gets a warning, and one with a POSITION does not', () => {
  const quiz = pos => book(`BOARD: After 1. e4 e5\nTITLE: Start\nLook at the pawns.\n\nQUIZ:\n${pos}QUESTION: On the board above, which pawn moved two squares?\nOPTIONS:\nA. e4\nB. a3\nCORRECT ANSWER: A\nEXPLANATION: The e-pawn.\n`);
  assert.ok(parseBookText(quiz('')).warnings.some(w => /no POSITION/.test(w.message)));
  assert.ok(!parseBookText(quiz('POSITION: After 1. e4 e5\n')).warnings.some(w => /no POSITION/.test(w.message)));
});

test('quizzes whose answer is always the same letter, and an unrealistic HOURS, are flagged', () => {
  const quizzes = Array.from({ length: 9 }, (_, i) => `QUIZ:\nQUESTION: Question ${i}?\nOPTIONS:\nA. Yes\nB. No\nCORRECT ANSWER: A\nEXPLANATION: Yes.\n`).join('\n');
  const text = book(quizzes).replace('DESCRIPTION:', 'HOURS: 40\nDESCRIPTION:');
  const result = parseBookText(text);
  assert.ok(result.warnings.some(w => /answer “A”/.test(w.message)));
  assert.ok(result.warnings.some(w => /HOURS is 40/.test(w.message)));
  assert.ok(result.stats.estimatedHours >= 0.5);
});

test('a video is a YouTube link', () => {
  const steps = parseBookText(TEMPLATE_TEXT).chapters.flatMap(c => c.lessons.flatMap(l => l.steps));
  assert.ok(steps.some(step => step.type === 'youtube'));
  const wrong = parseBookText(TEMPLATE_TEXT.replace('https://www.youtube.com/watch?v=ABCDEFGHIJK', 'https://example.com/a.mp4'));
  assert.ok(wrong.errors.some(error => /YouTube/.test(error.message || error)));
});
