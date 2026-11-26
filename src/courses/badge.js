/*
 * Completion badges are optional: an admin adds one to the end of a book, or not.
 * A book's badge settings: { name, color, threshold (percent of quizzes), requireFinal }.
 * A learner earns the badge when they have
 *   1. completed every lesson,
 *   2. solved at least `threshold` percent of the book's quizzes, and
 *   3. solved the final quiz (when `requireFinal`).
 * The final quiz is the quiz an author marked `final: true` (the last one if several are marked);
 * when none is marked, the last quiz in the book counts as the final quiz.
 * A book without quizzes only needs every lesson completed.
 */
export const BADGE_QUIZ_THRESHOLD = 80;
export const DEFAULT_BADGE = Object.freeze({ name: 'Course Champion', color: '#2f6690', threshold: BADGE_QUIZ_THRESHOLD, requireFinal: true });

/** Validate badge settings from the studio. `null` removes the badge from the book. */
export function normalizeBadgeSettings(input) {
  if (input === null || input === undefined || input === false) return null;
  if (typeof input !== 'object' || Array.isArray(input)) throw new Error('Badge settings must be an object.');
  const name = String(input.name ?? DEFAULT_BADGE.name).trim();
  if (!name || name.length > 60) throw new Error('Give the badge a name of at most 60 characters.');
  const color = /^#[0-9a-f]{6}$/i.test(input.color || '') ? input.color.toLowerCase() : DEFAULT_BADGE.color;
  const threshold = Number(input.threshold ?? DEFAULT_BADGE.threshold);
  if (!Number.isInteger(threshold) || threshold < 0 || threshold > 100) throw new Error('The quiz score must be a whole percentage from 0 to 100.');
  return { name, color, threshold, requireFinal: input.requireFinal !== false };
}

/**
 * @param lessons  [{ id, blocks: [step…] }] in course order
 * @param progress { completedLessonIds: [id…], lessonExercises: { [lessonId]: [stepId…] } }
 * @param settings the book's badge settings (threshold, requireFinal)
 */
export function badgeStatus(lessons, progress = {}, settings = DEFAULT_BADGE) {
  const threshold = Number.isInteger(settings?.threshold) ? settings.threshold : BADGE_QUIZ_THRESHOLD;
  const requireFinal = settings?.requireFinal !== false;
  const list = Array.isArray(lessons) ? lessons : [];
  const completed = new Set(Array.isArray(progress.completedLessonIds) ? progress.completedLessonIds : []);
  const solved = new Set();
  for (const [lessonId, ids] of Object.entries(progress.lessonExercises || {})) {
    if (Array.isArray(ids)) for (const id of ids) solved.add(`${lessonId}:${id}`);
  }
  const quizzes = [];
  for (const lesson of list) {
    for (const block of Array.isArray(lesson.blocks) ? lesson.blocks : []) {
      if (block?.type === 'quiz' && block.id) quizzes.push({ key: `${lesson.id}:${block.id}`, final: block.final === true, title: block.title || block.explanation || '' });
    }
  }
  const marked = quizzes.filter(quiz => quiz.final);
  const finalQuiz = requireFinal ? marked.at(-1) || quizzes.at(-1) || null : null;
  const solvedQuizzes = quizzes.filter(quiz => solved.has(quiz.key)).length;
  const quizScore = quizzes.length ? Math.round(solvedQuizzes / quizzes.length * 100) : 100;
  const lessonsDone = list.length > 0 && list.every(lesson => completed.has(lesson.id));
  const finalSolved = !finalQuiz || solved.has(finalQuiz.key);
  return {
    threshold,
    lessonsTotal: list.length,
    lessonsCompleted: list.filter(lesson => completed.has(lesson.id)).length,
    lessonsDone,
    quizTotal: quizzes.length,
    quizSolved: solvedQuizzes,
    quizScore,
    quizzesPassed: quizScore >= threshold,
    hasFinalQuiz: Boolean(finalQuiz),
    finalQuizTitle: finalQuiz?.title || '',
    finalSolved,
    eligible: lessonsDone && quizScore >= threshold && finalSolved,
  };
}
