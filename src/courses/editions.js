/*
 * Language editions: one course can exist in English and in Arabic. The editions share an
 * editionGroup; learners see a single course on every shelf, in the app's language when that
 * edition is available, and owning one edition opens both.
 */

const rank = (book, language) => (book.status === 'published' ? 2 : 0) + (book.language === language ? 1 : 0);

/** Every edition of a book (itself included), in the order the server listed them (oldest first). */
export function editionsOf(book, books) {
  if (!book?.editionGroup) return book ? [book] : [];
  const group = books.filter(item => item.editionGroup === book.editionGroup);
  return group.length ? group : [book];
}

/**
 * The main edition: the one the Studio lists and the one the other editions follow. The English
 * edition when there is one (both files of an import are created in the same instant, so creation
 * order alone would pick one at random), otherwise the first-created.
 */
export function mainEdition(book, books) {
  const all = editionsOf(book, books);
  return all.find(item => item.language === 'en') || all[0] || book;
}

/** The edition of `book` to show in `language` (a published one when the book itself is published). */
export function editionFor(book, books, language) {
  if (!book || book.language === language || !book.editionGroup) return book;
  const match = books.find(item => item.editionGroup === book.editionGroup && item.id !== book.id && item.language === language
    && (item.status === 'published' || book.status !== 'published'));
  return match || book;
}

/** Collapse editions into one book each, picking the best one for the app language. Keeps shelf order. */
export function localizeBooks(books, language) {
  const best = new Map();
  for (const book of books) {
    if (!book.editionGroup) continue;
    const current = best.get(book.editionGroup);
    if (!current || rank(book, language) > rank(current, language)) best.set(book.editionGroup, book);
  }
  const placed = new Set();
  const out = [];
  for (const book of books) {
    if (!book.editionGroup) { out.push(book); continue; }
    if (placed.has(book.editionGroup)) continue;
    placed.add(book.editionGroup);
    out.push(best.get(book.editionGroup));
  }
  return out;
}

/** Studio shelf: one row per course (its main edition), with the other editions attached. */
export function studioBooks(books) {
  return books.filter(book => mainEdition(book, books).id === book.id);
}

/** An instructor's published books, one for each book, in the reader's language when there is one. */
export function booksByInstructor(handle, books, language) {
  const seen = new Map();
  for (const item of books) {
    const key = item.editionGroup || item.id;
    if (!handle || item.status !== 'published' || item.teacher?.handle !== handle) continue;
    if (!seen.has(key) || item.language === language) seen.set(key, item);
  }
  return [...seen.values()];
}

/** The same instructor's other books. */
export function otherBooksBy(book, books, language) {
  const key = item => item.editionGroup || item.id;
  return booksByInstructor(book.teacher?.handle, books, language).filter(item => key(item) !== key(book));
}
