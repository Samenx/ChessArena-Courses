import { categoriesOf } from './metadata.js';

const LEVELS = ['Beginner', 'Intermediate', 'Advanced'];

/**
 * Rank published courses for a learner. `prefs` = { level, interests: [category…] }.
 * Courses that match the interests and the level come first; a free sample lesson and a free price
 * help a newcomer try before committing. Owned courses are left out.
 */
export function recommendBooks(books, prefs = {}, limit = 4) {
  const interests = new Set((prefs.interests || []).map(item => String(item).toLowerCase()));
  const level = LEVELS.indexOf(prefs.level);
  return (books || [])
    .filter(book => book.status === 'published' && !book.owned && (book.lessons?.length || 0) > 0)
    .map((book, order) => {
      let score = 0;
      for (const category of categoriesOf(book)) if (interests.has(category.toLowerCase())) score += 3;
      const distance = level < 0 ? 0 : Math.abs(LEVELS.indexOf(book.level) - level);
      if (level >= 0) score += distance === 0 ? 2 : distance === 1 ? 0.5 : -1;
      if ((book.lessons || []).some(lesson => lesson.isPreview)) score += 1;
      if (!Number(book.price)) score += 0.5;
      return { book, score, order };
    })
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, limit)
    .map(item => item.book);
}

/** The first lesson a visitor may try for free, or null. */
export function firstPreviewLesson(book) {
  const index = (book?.lessons || []).findIndex(lesson => lesson.isPreview);
  return index < 0 ? null : { index, lesson: book.lessons[index] };
}
