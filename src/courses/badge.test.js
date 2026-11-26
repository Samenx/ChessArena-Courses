import test from 'node:test';
import assert from 'node:assert/strict';
import { badgeStatus, normalizeBadgeSettings } from './badge.js';

test('badge settings are optional and validated per book', () => {
  assert.equal(normalizeBadgeSettings(null), null);
  assert.deepEqual(normalizeBadgeSettings({ name: ' Endgame Master ', color: '#ABCDEF', threshold: 70, requireFinal: false }), { name: 'Endgame Master', color: '#abcdef', threshold: 70, requireFinal: false });
  assert.equal(normalizeBadgeSettings({}).threshold, 80);
  assert.throws(() => normalizeBadgeSettings({ name: '' }), /name/);
  assert.throws(() => normalizeBadgeSettings({ threshold: 120 }), /0 to 100/);
});

test('the admin can lower the quiz score and drop the final quiz', () => {
  const lessons = [{ id: 'l', blocks: [{ id: 'a', type: 'quiz' }, { id: 'b', type: 'quiz' }] }];
  const progress = { completedLessonIds: ['l'], lessonExercises: { l: ['a'] } };
  assert.equal(badgeStatus(lessons, progress).eligible, false);
  assert.equal(badgeStatus(lessons, progress, { threshold: 50, requireFinal: false }).eligible, true);
  assert.equal(badgeStatus(lessons, progress, { threshold: 50, requireFinal: true }).eligible, false);
});

const quiz = (id, extra = {}) => ({ id, type: 'quiz', title: id, ...extra });
const lessons = [
  { id: 'l1', blocks: [{ id: 't', type: 'text' }, quiz('q1'), quiz('q2')] },
  { id: 'l2', blocks: [quiz('q3'), quiz('q4'), quiz('q5')] },
];

test('requires every lesson, 80% of quizzes and the final quiz', () => {
  const all = { completedLessonIds: ['l1', 'l2'], lessonExercises: { l1: ['q1', 'q2'], l2: ['q3', 'q5'] } };
  const status = badgeStatus(lessons, all);
  assert.equal(status.quizScore, 80);
  assert.equal(status.finalSolved, true);
  assert.equal(status.eligible, true);
});

test('fails without the final quiz even at 80%', () => {
  const status = badgeStatus(lessons, { completedLessonIds: ['l1', 'l2'], lessonExercises: { l1: ['q1', 'q2'], l2: ['q3', 'q4'] } });
  assert.equal(status.quizScore, 80);
  assert.equal(status.finalSolved, false);
  assert.equal(status.eligible, false);
});

test('an author-marked final quiz wins over the last quiz', () => {
  const marked = [{ id: 'l1', blocks: [quiz('q1', { final: true }), quiz('q2')] }];
  const status = badgeStatus(marked, { completedLessonIds: ['l1'], lessonExercises: { l1: ['q1'] } });
  assert.equal(status.finalQuizTitle, 'q1');
  assert.equal(status.quizScore, 50);
  assert.equal(status.eligible, false);
});

test('below 80% or with an unfinished lesson there is no badge; no quizzes means lessons are enough', () => {
  assert.equal(badgeStatus(lessons, { completedLessonIds: ['l1', 'l2'], lessonExercises: { l2: ['q5'] } }).eligible, false);
  assert.equal(badgeStatus(lessons, { completedLessonIds: ['l1'], lessonExercises: { l1: ['q1', 'q2'], l2: ['q3', 'q4', 'q5'] } }).eligible, false);
  assert.equal(badgeStatus([{ id: 'a', blocks: [] }], { completedLessonIds: ['a'] }).eligible, true);
  assert.equal(badgeStatus([], {}).eligible, false);
});
