import { isPuzzleBlock } from './puzzleCount.js';
import { stepsFromLesson } from './steps.js';

/**
 * The puzzles of one lesson, in order: [{ key, step, stepIndex, at }] where `at` is the puzzle's place
 * among the lesson's puzzles. Blocks saved without an id get a random one each time they are read, so
 * their place in the lesson is their key.
 */
export function lessonPuzzles(lesson) {
  const own = new Set([...(lesson?.pages || []).flatMap(page => page?.blocks || []), ...(lesson?.content || [])].map(block => block?.id).filter(Boolean));
  const out = [];
  stepsFromLesson(lesson).forEach((step, stepIndex) => {
    if (isPuzzleBlock(step)) out.push({ key: own.has(step.id) ? String(step.id) : `${lesson.id}:${stepIndex}`, step, stepIndex, at: out.length });
  });
  return out;
}

/** Cleans a list of puzzle keys an author marked free. */
export function normalizeFreePuzzles(value) {
  if (!Array.isArray(value) || value.length > 5000 || value.some(key => typeof key !== 'string' || !key || key.length > 200)) throw new Error('The list of free puzzles could not be read.');
  return [...new Set(value)];
}

/**
 * The same puzzles in another language edition of the book. Editions are the same course, so a puzzle
 * is matched by its place: chapter, lesson, and number in the lesson.
 */
export function translateFreePuzzles(keys, from, to) {
  const free = new Set(keys);
  const out = [];
  (from || []).forEach((chapter, c) => (chapter.lessons || []).forEach((lesson, l) => {
    const other = to?.[c]?.lessons?.[l];
    if (!other) return;
    const theirs = lessonPuzzles(other);
    for (const puzzle of lessonPuzzles(lesson)) if (free.has(puzzle.key) && theirs[puzzle.at]) out.push(theirs[puzzle.at].key);
  }));
  return out;
}
