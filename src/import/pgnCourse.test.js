import test from 'node:test';
import assert from 'node:assert/strict';
import { lichessStudyId, pgnToCourse } from './pgnCourse.js';

const STUDY = `[Event "Vienna ideas: Main line"]
[Site "https://lichess.org/study/abcdEFGH/12345678"]
[Orientation "white"]

{ The Vienna starts here. } 1. e4 e5 2. Nc3 { Flexible. } (2. Nf3 Nc6) 2... Nf6 *

[Event "Vienna ideas: Gambit"]
[Site "https://lichess.org/study/abcdEFGH/87654321"]
[Orientation "black"]

1. e4 e5 2. Nc3 Nf6 3. f4 *
`;

test('a Lichess study becomes one lesson per chapter with variations as extra lines', () => {
  const course = pgnToCourse(STUDY);
  assert.equal(course.title, 'Vienna ideas');
  assert.deepEqual(course.errors, []);
  const [first, second] = course.chapters[0].lessons;
  assert.equal(first.title, 'Main line');
  assert.equal(first.steps.length, 2);
  assert.equal(first.steps[0].explanation, 'The Vienna starts here.');
  assert.equal(first.steps[0].moves[2].explanation, 'Flexible.');
  assert.match(first.steps[1].title, /^Variation: 2\. ?Nf3 instead of 2\. ?Nc3$/);
  assert.equal(second.title, 'Gambit');
  assert.equal(second.steps[0].userColor, 'b');
  assert.deepEqual(course.stats, { games: 2, lessons: 2, steps: 3 });
});

test('games with illegal moves are reported and left out', () => {
  const course = pgnToCourse(`[Event "Good"]\n\n1. e4 e5 *\n\n[Event "Bad"]\n\n1. e4 e4 *\n`, { title: 'Mine' });
  assert.equal(course.title, 'Mine');
  assert.equal(course.chapters[0].lessons.length, 1);
  assert.equal(course.errors.length, 1);
  assert.equal(course.errors[0].game, 2);
});

test('player games are titled by players and year; FEN starts are respected', () => {
  const course = pgnToCourse(`[White "Tal"]\n[Black "Botvinnik"]\n[Date "1960.03.15"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]\n[SetUp "1"]\n\n1. e4 Kd7 *\n`);
  const lesson = course.chapters[0].lessons[0];
  assert.equal(lesson.title, 'Tal – Botvinnik, 1960');
  assert.equal(lesson.steps[0].fen, '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1');
});

test('empty input explains itself', () => {
  assert.equal(pgnToCourse('').errors.length, 1);
});

test('Lichess study addresses', () => {
  assert.equal(lichessStudyId('https://lichess.org/study/abcdEFGH'), 'abcdEFGH');
  assert.equal(lichessStudyId('lichess.org/study/abcdEFGH/12345678'), 'abcdEFGH');
  assert.equal(lichessStudyId('https://evil.test/study/abcdEFGH'), '');
  assert.equal(lichessStudyId('https://lichess.org/abcdEFGH'), '');
});
