import { lessonPuzzles } from './lessonPuzzles.js';
import { lessonPuzzleCount } from './puzzleCount.js';

// Lessons are kept between requests (server/lib/catalog.js), so their locked form is worked out once.
const locked = new WeakMap();
function hideLessonContent(lesson, free) {
  // Free sample lessons stay readable so visitors can try the course before enrolling.
  if (lesson?.isPreview === true) return lesson;
  const known = lesson && !free.size ? locked.get(lesson) : null;
  if (known) return known;
  const hidden = {
    ...lesson,
    text: '',
    moves: '',
    note: '',
    fen: null,
    content: [],
    pages: [],
    puzzleCount: lessonPuzzleCount(lesson), // only how many: Road to Queen shows what the full course holds
    ...(free.size ? { freePuzzles: lessonPuzzles(lesson).filter(puzzle => free.has(puzzle.key)) } : {}),
  };
  if (lesson && !free.size) locked.set(lesson, hidden);
  return hidden;
}

/** Remove paid lesson material before a catalogue response leaves the server. */
export function projectBookForViewer(book, { isAdmin = false, isCreator = false } = {}) {
  const canReadContent = isAdmin || isCreator || book.owned === true;
  if (canReadContent) return { ...book, canManage: isAdmin || isCreator };
  const free = new Set(book.freePuzzles || []);
  const hide = lesson => hideLessonContent(lesson, free);
  const { freePuzzles, ...open } = book;
  const lessons = (book.lessons || []).map(hide);
  const chapterList = (book.chapterList || []).map(chapter => ({
    ...chapter,
    lessons: (chapter.lessons || []).map(hide),
  }));
  return { ...open, lessons, chapterList, canManage: false };
}
