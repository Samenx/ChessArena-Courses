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

/** Other published books by the same instructor, one for each book, in the reader's language when there is one. */
export function otherBooksBy(book, books, language) {
  const name = String(book.author || '').trim().toLowerCase();
  if (!name) return [];
  const group = item => item.editionGroup || item.id;
  const seen = new Map();
  for (const item of books) {
    if (!item.byInstructor || item.status !== 'published' || group(item) === group(book) || String(item.author || '').trim().toLowerCase() !== name) continue;
    if (!seen.has(group(item)) || item.language === language) seen.set(group(item), item);
  }
  return [...seen.values()];
}
