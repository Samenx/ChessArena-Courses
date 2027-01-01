/** What an admin should look at first in a book that waits for review. Pure. */
import { bookReadiness, stepsFromLesson } from './steps.js';

const SKIP = new Set(['id', '_pageId', 'type', 'legacy', 'correct', 'userColor', 'orientation']);
const MIN = 80; // letters: a shorter lesson says too little to call it a copy
const prints = new WeakMap();

function words(value, key, found) {
  if (SKIP.has(key)) return found;
  if (typeof value === 'string') { if (value.trim()) found.push(value.trim()); }
  else if (value && typeof value === 'object') for (const [name, inner] of Object.entries(value)) words(inner, Array.isArray(value) ? key : name, found);
  return found;
}

/** The text and moves of a lesson, without ids, letter case and spacing; '' when there is too little to compare. */
export function lessonPrint(lesson) {
  if (!prints.has(lesson)) {
    const text = words(stepsFromLesson(lesson), '', []).join(' ').toLowerCase().replace(/\s+/g, ' ');
    prints.set(lesson, text.length >= MIN ? text : '');
  }
  return prints.get(lesson);
}

const sameBook = (a, b) => a.id === b.id || (a.editionGroup && a.editionGroup === b.editionGroup);

/** { unfinished, noDescription, noCover, copies: [{ id, title, lessons }] } for `book` beside all `books`. */
export function bookChecks(book, books) {
  const ready = bookReadiness(book);
  const mine = new Set((book.lessons || []).map(lessonPrint).filter(Boolean));
  const copies = books.filter(other => !sameBook(book, other))
    .map(other => ({ id: other.id, title: other.title, lessons: (other.lessons || []).filter(lesson => mine.has(lessonPrint(lesson))).length }))
    .filter(row => row.lessons > 0).sort((a, b) => b.lessons - a.lessons);
  return { unfinished: ready.needsWork.length, noDescription: !ready.items.find(item => item.key === 'description').done, lessons: ready.lessonCount, copies };
}

/** The notes on single lessons an admin sends: [{ lessonId, note }], only for lessons of this book. */
export function normalizeLessonNotes(input, lessonIds) {
  if (input === undefined) return [];
  if (!Array.isArray(input) || input.length > 50) throw new Error('Write notes on up to 50 lessons.');
  return input.map(row => {
    const note = typeof row?.note === 'string' ? row.note.trim() : '';
    if (!lessonIds.includes(row?.lessonId)) throw new Error('This lesson is not in the book.');
    if (!note || note.length > 1000) throw new Error('A note on a lesson can have up to 1,000 characters.');
    return { lessonId: row.lessonId, note };
  });
}
