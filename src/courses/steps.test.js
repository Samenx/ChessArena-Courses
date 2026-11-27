import test from 'node:test';
import assert from 'node:assert/strict';
import { endPositionOfStep, prepareStepsForSave, bookReadiness, lessonExerciseIds, lessonStatus, pagesFromSteps, stepIssues, stepKind, stepsFromLesson } from './steps.js';
import { createEmptyExercise } from '../chess/exercise.js';
import { normalizeLessonPages } from './pages.js';

const PAGE_ID = '0194a7b2-3c6d-4e8f-9a01-23456789abcd';
const solved = () => ({
  ...createEmptyExercise(),
  root: { id: 'root', children: [{ id: 'n1', san: 'e4', automatic: false, accepted: true, explanation: 'Good.', feedback: '', children: [] }] },
});

test('flattens pages into steps and keeps single-block page ids stable on save', () => {
  const lesson = { pages: [
    { id: PAGE_ID, title: 'One', blocks: [{ id: 'a', type: 'text', explanation: 'Hello' }] },
    { id: 'legacy-page-1', title: 'Two', blocks: [{ id: 'b', type: 'text', explanation: 'x' }, { id: 'c', type: 'text', explanation: 'y' }] },
  ] };
  const steps = stepsFromLesson(lesson);
  assert.deepEqual(steps.map(s => s.id), ['a', 'b', 'c']);
  const pages = pagesFromSteps(steps);
  assert.equal(pages[0].id, PAGE_ID);
  assert.equal(pages.length, 3);
  assert.equal(pages[0].blocks[0]._pageId, undefined);
  assert.doesNotThrow(() => normalizeLessonPages({ pages }));
});

test('a legacy PGN-only lesson becomes one playable line step', () => {
  const steps = stepsFromLesson({ id: 'l1', title: 'Vienna', moves: '1. e4 e5 2. Nc3', note: 'Flexible development.' });
  assert.equal(steps.length, 1);
  assert.equal(steps[0].type, 'line');
  assert.deepEqual(steps[0].moves.map(m => m.san), ['e4', 'e5', 'Nc3']);
  assert.equal(steps[0].explanation, 'Flexible development.');
});

test('classifies steps for the editor', () => {
  assert.equal(stepKind({ type: 'text' }), 'explain');
  assert.equal(stepKind({ type: 'line' }), 'explain');
  assert.equal(stepKind({ type: 'position', expectedMove: 'e4' }), 'exercise');
  assert.equal(stepKind({ type: 'exercise' }), 'exercise');
  assert.equal(stepKind({ type: 'lichess' }), 'media');
});

test('reports what an author still has to do on each step', () => {
  assert.match(stepIssues({ type: 'text', explanation: '' })[0], /Write the text/);
  assert.deepEqual(stepIssues({ type: 'text', explanation: 'Ready' }), []);
  // Training boards: an empty board or a lone pawn is a valid board to show; two kings of one colour is not.
  assert.deepEqual(stepIssues({ type: 'position', fen: '8/8/8/8/8/8/8/8 w - - 0 1', explanation: 'x' }), []);
  assert.deepEqual(stepIssues({ type: 'position', fen: '8/8/8/8/4P3/8/8/8 w - - 0 1', explanation: 'x' }), []);
  assert.match(stepIssues({ type: 'position', fen: '8/8/8/8/8/8/8/KK6 w - - 0 1', explanation: 'x' })[0], /one king/);
  assert.match(stepIssues({ type: 'position', fen: '8/8/8/8/8/8/8/4P3 w - - 0 1', explanation: 'x' })[0], /Pawns/);
  assert.match(stepIssues({ type: 'exercise', exercise: createEmptyExercise() }).join(' '), /correct move/);
  assert.deepEqual(stepIssues({ type: 'exercise', exercise: solved() }), []);
  assert.match(stepIssues({ type: 'image' })[0], /Upload/);
});

test('lesson and book readiness drive the publishing checklist', () => {
  const ready = { id: 'r', title: 'Ready', pages: [{ title: '', blocks: [{ id: 'x', type: 'exercise', exercise: solved() }] }] };
  const empty = { id: 'e', title: 'Empty', pages: [] };
  assert.equal(lessonStatus(ready).state, 'ready');
  assert.equal(lessonStatus(empty).state, 'empty');
  assert.deepEqual(lessonExerciseIds(ready), ['x']);
  const book = { title: 'Book', description: 'A long enough description.', chapterList: [{ title: 'C1', lessons: [ready, empty] }] };
  const result = bookReadiness(book);
  assert.equal(result.ready, false);
  assert.deepEqual(result.needsWork.map(item => item.id), ['e']);
  book.chapterList[0].lessons = [ready];
  assert.equal(bookReadiness(book).ready, true);
});

test('half-built exercises are saved as drafts and restored as exercises', () => {
  const broken = { id: 'x', type: 'exercise', exercise: { ...createEmptyExercise('8/8/8/8/8/8/8/8 w - - 0 1') } };
  const [draft] = prepareStepsForSave([broken]);
  assert.equal(draft.type, 'draft-exercise');
  assert.equal(stepKind(draft), 'exercise');
  const [fixed] = prepareStepsForSave([{ ...draft, exercise: solved() }]);
  assert.equal(fixed.type, 'exercise');
});

test('new steps continue from where the previous step left the board', () => {
  const line = { type: 'line', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', moves: [{ san: 'e4' }, { san: 'e5' }] };
  assert.match(endPositionOfStep(line), /^rnbqkbnr\/pppp1ppp\/8\/4p3\/4P3/);
  assert.match(endPositionOfStep({ type: 'exercise', exercise: solved() }), /4P3/);
  assert.equal(endPositionOfStep({ type: 'text' }), null);
});

test('maps reader steps to stored pages and back, including multi-block pages', async () => {
  const { stepToPage, pageToStep } = await import('./steps.js');
  const lesson = { pages: [
    { id: PAGE_ID, title: 'a', blocks: [{ id: '1' }] },
    { id: 'p2', title: 'b', blocks: [{ id: '2' }, { id: '3' }] },
  ] };
  assert.deepEqual(stepToPage(lesson, 0), { pageIndex: 0, pageId: PAGE_ID });
  assert.deepEqual(stepToPage(lesson, 2), { pageIndex: 1, pageId: null });
  assert.equal(pageToStep(lesson, 1), 1);
  assert.equal(pageToStep(lesson, 0, PAGE_ID), 0);
  assert.deepEqual(stepToPage({ moves: '1. e4' }, 0), { pageIndex: 0, pageId: null });
});
