import { lessonPuzzleCount } from './puzzleCount.js';

function hideLessonContent(lesson) {
  // Free sample lessons stay readable so visitors can try the course before enrolling.
  if (lesson?.isPreview === true) return lesson;
  return {
    ...lesson,
    text: '',
    moves: '',
    note: '',
    fen: null,
    content: [],
    pages: [],
    puzzleCount: lessonPuzzleCount(lesson), // only how many: Road to Queen shows what the full course holds
  };
}

/** Remove paid lesson material before a catalogue response leaves the server. */
export function projectBookForViewer(book, { isAdmin = false, isCreator = false } = {}) {
  const canReadContent = isAdmin || isCreator || book.owned === true;
  if (canReadContent) return { ...book, canManage: isAdmin || isCreator };
  const lessons = (book.lessons || []).map(hideLessonContent);
  const chapterList = (book.chapterList || []).map(chapter => ({
    ...chapter,
    lessons: (chapter.lessons || []).map(hideLessonContent),
  }));
  return { ...book, lessons, chapterList, canManage: false };
}
