/**
 * Puzzle of the day: one exercise from content anyone may open (free sample lessons; the server passes
 * the anonymous catalogue, which already strips every lesson a visitor cannot open),
 * the same for everyone on a given date.
 */
import { stepsFromLesson, stepKind } from './steps.js';

/** Small stable hash, so the choice depends only on the date. */
export function dayIndex(date, count) {
  if (!count) return -1;
  let h = 2166136261;
  for (const ch of String(date)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return (h >>> 0) % count;
}

/** All exercises that may be shown publicly: [{ book, lesson, lessonIndex, step }]. */
export function publicExercises(books = []) {
  const out = [];
  for (const book of books) {
    if (book.status !== 'published') continue;
    const free = !Number(book.price);
    (book.lessons || []).forEach((lesson, lessonIndex) => {
      if (!free && lesson.isPreview !== true) return;
      for (const step of stepsFromLesson(lesson)) if (stepKind(step) === 'exercise' && step.type === 'exercise') out.push({ book, lesson, lessonIndex, step });
    });
  }
  return out.sort((a, b) => `${a.book.id}:${a.step.id}`.localeCompare(`${b.book.id}:${b.step.id}`));
}

const DAY = 86_400_000;
const gcd = (a, b) => (b ? gcd(b, a % b) : a);

/**
 * Which exercise a date gets. Consecutive days walk through the whole pool (a stride coprime with its
 * size) before any puzzle comes back, so a small pool never repeats within days.
 */
export function rotationIndex(date, count) {
  if (!count) return -1;
  const day = Math.floor(Date.parse(`${date}T00:00:00Z`) / DAY);
  if (!Number.isFinite(day)) return dayIndex(date, count);
  const stride = [7919, 104729, 1299709].find(p => gcd(p, count) === 1) || 1;
  return ((day * stride) % count + count) % count;
}

export function puzzleOfTheDay(books, date) {
  const all = publicExercises(books);
  const index = rotationIndex(date, all.length);
  return index < 0 ? null : all[index];
}

/** The dates before `date`, newest first: the puzzle archive. */
export function earlierDates(date, count = 6) {
  const time = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(time)) return [];
  return Array.from({ length: count }, (_, i) => new Date(time - (i + 1) * DAY).toISOString().slice(0, 10));
}
