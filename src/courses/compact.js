/**
 * The course list as it travels. Each lesson used to be sent three times (in the course, in its chapter, and its
 * steps again outside their pages), and every locked lesson carried its empty fields. `compactBooks` leaves
 * out what `expandBooks` can put back in the browser.
 */
import { flattenLessonPages } from './pages.js';

const EMPTY = { text: '', moves: '', note: '', fen: null, content: [], pages: [] };
const isEmpty = value => value === '' || value == null || (Array.isArray(value) && !value.length);

function compactLesson(lesson) {
  const out = {};
  for (const [key, value] of Object.entries(lesson)) {
    if (key in EMPTY && isEmpty(value)) continue;
    if (key === 'content' && lesson.pages?.length) continue;
    out[key] = value;
  }
  return out;
}
export const compactBooks = books => books.map(({ lessons, ...book }) => ({
  ...book, chapterList: book.chapterList.map(chapter => ({ ...chapter, lessons: chapter.lessons.map(compactLesson) })),
}));

const expandLesson = lesson => ({ ...EMPTY, ...(lesson.pages?.length ? { content: flattenLessonPages(lesson.pages) } : {}), ...lesson });
/** The list as the pages use it. A list that was sent whole stays as it is. */
export const expandBooks = rows => rows.map(book => {
  const chapterList = (book.chapterList || []).map(chapter => (book.lessons ? chapter : { ...chapter, lessons: (chapter.lessons || []).map(expandLesson) }));
  return { ...book, objectives: book.objectives || [], chapterList, lessons: book.lessons || chapterList.flatMap(chapter => chapter.lessons) };
});
