/*
 * Road to Queen: every puzzle of a book, played in one place. The learner starts as a pawn and is
 * promoted as the book's puzzles are solved. Pure rules, shared by the page, the server and the tests.
 */
import { validateExercise } from '../chess/exercise.js';
import { isPuzzleBlock, lessonPuzzleCount } from '../courses/puzzleCount.js';
import { legacyPositionToExercise, stepsFromLesson } from '../courses/steps.js';

/** The pieces on the road and the share of the book each one takes. */
export const RANKS = [
  { id: 'pawn', at: 0 },
  { id: 'knight', at: 0.1 },
  { id: 'bishop', at: 0.35 },
  { id: 'rook', at: 0.65 },
  { id: 'queen', at: 1 },
];

export const MODES = ['three_minutes', 'three_lives'];
export const RUN = { ms: 180_000, missMs: 10_000, bonusMs: 5_000, bonusEvery: 5, lives: 3 };

/** A puzzle's record is { s: 1 tried | 2 solved | 3 solved clean, a: true while it waits for a second chance }. */
export const TRIED = 1, SOLVED = 2, CLEAN = 3;

/**
 * The puzzles this reader can open, in book order:
 * [{ key, step, number, lessonId, lessonIndex, stepIndex, lessonTitle, chapterIndex }].
 */
export function openPuzzles(book) {
  const out = [];
  const seen = new Set();
  let number = 0;
  let lessonIndex = -1;
  (book?.chapterList || []).forEach((chapter, chapterIndex) => {
    for (const lesson of chapter.lessons || []) {
      lessonIndex += 1;
      const steps = lesson.puzzleCount === undefined ? stepsFromLesson(lesson) : [];
      // blocks saved without an id get a random one each time they are read: their place is the stable key
      const own = new Set([...(lesson.pages || []).flatMap(page => page?.blocks || []), ...(lesson.content || [])].map(block => block?.id).filter(Boolean));
      steps.forEach((step, stepIndex) => {
        if (!isPuzzleBlock(step)) return;
        number += 1;
        const key = own.has(step.id) ? String(step.id) : `${lesson.id}:${stepIndex}`;
        if (seen.has(key)) return;
        seen.add(key);
        out.push({ key, step, number, lessonId: lesson.id, lessonIndex, stepIndex, lessonTitle: lesson.title, chapterIndex });
      });
      if (!steps.length) number += lessonPuzzleCount(lesson);
    }
  });
  return out;
}

/** False for a puzzle whose position or moves cannot be played. */
export function isPlayable(puzzle) {
  try {
    validateExercise(puzzle.step.type === 'position' ? legacyPositionToExercise(puzzle.step) : puzzle.step.exercise);
    return true;
  } catch { return false; }
}

/** Every puzzle of the book, including those in lessons this reader cannot open. */
export function totalPuzzles(book) {
  return (book?.chapterList || []).reduce((n, chapter) => n + (chapter.lessons || []).reduce((m, lesson) => m + lessonPuzzleCount(lesson), 0), 0);
}

/**
 * The record after one try. `solved`: the puzzle was finished. `clean`: without a wrong move or a hint.
 * Any slip puts the puzzle in second chances; only a clean solve takes it out again.
 */
export function nextRecord(old, { solved, clean }) {
  const now = solved ? (clean ? CLEAN : SOLVED) : TRIED;
  return { s: Math.max(old?.s || 0, now), a: !(solved && clean) };
}

/** Two records of the same puzzle (two devices, or a visitor who signs in): the best result wins; `newer` decides second chances. */
export function mergeRecord(old, newer) {
  return { s: Math.max(old?.s || 0, newer?.s || 0), a: newer ? Boolean(newer.a) : Boolean(old?.a) };
}

const needed = (rank, total) => Math.ceil(rank.at * total - 1e-9);

/** Where the learner stands on the road. */
export function roadStatus(puzzles, results = {}, total = puzzles.length) {
  const solved = puzzles.filter(p => results[p.key]?.s >= SOLVED).length;
  const clean = puzzles.filter(p => results[p.key]?.s === CLEAN).length;
  const again = puzzles.filter(p => results[p.key]?.a);
  const index = total ? RANKS.reduce((best, rank, i) => (i === 0 || solved >= Math.max(1, needed(rank, total)) ? i : best), 0) : 0;
  const next = RANKS[index + 1] || null;
  return {
    solved, clean, again, total,
    percent: total ? Math.min(100, (solved / total) * 100) : 0,
    rank: RANKS[index].id, rankIndex: index,
    next: next?.id || null, toNext: next ? Math.max(1, needed(next, total)) - solved : 0,
  };
}

/** The next puzzle to solve after `key` in book order, going round to the start once. Null when all are solved. */
export function nextOnRoad(puzzles, results = {}, key = null) {
  const from = puzzles.findIndex(p => p.key === key) + 1;
  const order = [...puzzles.slice(from), ...puzzles.slice(0, from)];
  return order.find(p => p.key !== key && !(results[p.key]?.s >= SOLVED)) || null;
}

/** Puzzles for a run. Three minutes mixes the whole book; three lives climbs from its early pages to its last. */
export function runOrder(puzzles, mode, random = Math.random) {
  const n = puzzles.length;
  return puzzles
    .map((puzzle, i) => ({ puzzle, at: mode === 'three_lives' ? i / n + (random() - 0.5) * 0.3 : random() }))
    .sort((a, b) => a.at - b.at)
    .map(item => item.puzzle);
}

/** How many puzzles the best run had solved by this moment: the ghost to race. `timeline` is in ms. */
export function ghostAt(timeline, elapsed) {
  return (timeline || []).filter(time => time <= elapsed).length;
}

/** A finished run's timeline as the server keeps it, or null when it cannot be one. */
export function cleanTimeline(value, score) {
  if (!Array.isArray(value) || value.length !== score) return null;
  let last = 0;
  for (const time of value) {
    if (!Number.isInteger(time) || time < last || time > 86_400_000) return null;
    last = time;
  }
  return value;
}

export const clock = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
