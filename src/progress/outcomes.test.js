import test from 'node:test';
import assert from 'node:assert/strict';
import { courseOutcome, skillSummary } from './outcomes.js';

const quiz = id => ({ id, type: 'quiz', explanation: 'Q', options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }], correct: ['a'] });
const lesson = (id, blocks) => ({ id, title: id, content: blocks });
const book = {
  id: 'b1', category: 'Tactics', categories: ['Tactics', 'Endgames'],
  lessons: [lesson('l1', [quiz('q1')]), lesson('l2', [quiz('q2')]), lesson('l3', [{ id: 't', type: 'text', explanation: 'x' }])],
};
book.chapterList = [{ id: 'c1', title: 'Forks', lessons: book.lessons.slice(0, 2) }, { id: 'c2', title: 'Pins', lessons: book.lessons.slice(2) }];

test('counts topics, exercises and badge requirements', () => {
  const outcome = courseOutcome(book, { completedLessonIds: ['l1', 'l2'], lessonExercises: { l1: ['q1'] } });
  assert.equal(outcome.topicsDone, 1);
  assert.deepEqual(outcome.topics.map(t => t.done), [true, false]);
  assert.equal(outcome.exercisesSolved, 1);
  assert.equal(outcome.exercisesTotal, 2);
  assert.equal(outcome.badge.quizScore, 50);
  assert.equal(outcome.badge.eligible, false);
});

test('summarizes skills by category', () => {
  const skills = skillSummary([book], () => ({ completedLessonIds: ['l1'], lessonExercises: { l1: ['q1'] } }));
  assert.deepEqual(skills.map(s => [s.skill, s.lessonsDone, s.exercisesSolved]), [['Endgames', 1, 1], ['Tactics', 1, 1]]);
});
