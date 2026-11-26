/*
 * Progress that means something: topics (chapters) mastered, exercises solved, quiz score and badge
 * requirements for one course, and a skills summary (by category) across a learner's courses.
 */
import { badgeStatus } from '../courses/badge.js';
import { categoriesOf } from '../courses/metadata.js';
import { isGraded, stepsFromLesson } from '../courses/steps.js';
import { completedExerciseIds, completedLessonIds } from './completion.js';

export function courseOutcome(book, progress = {}) {
  const done = new Set(completedLessonIds(progress));
  const lessons = book?.lessons || [];
  const blocksByLesson = new Map(lessons.map(lesson => [lesson.id, stepsFromLesson(lesson)]));
  let exercisesTotal = 0;
  let exercisesSolved = 0;
  for (const lesson of lessons) {
    const graded = (blocksByLesson.get(lesson.id) || []).filter(isGraded);
    const solved = new Set(completedExerciseIds(progress, lesson.id));
    exercisesTotal += graded.length;
    exercisesSolved += graded.filter(step => solved.has(step.id)).length;
  }
  const topics = (book?.chapterList || []).map(chapter => {
    const ids = (chapter.lessons || []).map(lesson => lesson.id);
    const completed = ids.filter(id => done.has(id)).length;
    return { id: chapter.id, title: chapter.title, completed, total: ids.length, done: ids.length > 0 && completed === ids.length };
  });
  const badge = badgeStatus(lessons.map(lesson => ({ id: lesson.id, blocks: blocksByLesson.get(lesson.id) || [] })), progress, book?.badge || undefined);
  return { topics, topicsDone: topics.filter(topic => topic.done).length, exercisesSolved, exercisesTotal, badge, hasBadge: Boolean(book?.badge) };
}

export function skillSummary(books, progressFor) {
  const skills = new Map();
  for (const book of books || []) {
    const outcome = courseOutcome(book, progressFor(book.id) || {});
    const lessonsDone = completedLessonIds(progressFor(book.id)).length;
    for (const name of categoriesOf(book)) {
      const entry = skills.get(name) || { skill: name, courses: 0, lessonsDone: 0, lessonsTotal: 0, topicsDone: 0, exercisesSolved: 0 };
      entry.courses += 1;
      entry.lessonsDone += lessonsDone;
      entry.lessonsTotal += book.lessons?.length || 0;
      entry.topicsDone += outcome.topicsDone;
      entry.exercisesSolved += outcome.exercisesSolved;
      skills.set(name, entry);
    }
  }
  return [...skills.values()].sort((a, b) => b.lessonsDone - a.lessonsDone || a.skill.localeCompare(b.skill));
}
