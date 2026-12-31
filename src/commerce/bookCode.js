/**
 * A code that came with a book's link (/courses/<id>?code=XXXX). It is kept in this tab through sign-in,
 * sign-up and a reload, until it is used, refused or removed.
 */
import { normalizePromoCode } from './promo.js';

const KEY = 'ca-book-code';
const storage = () => { try { return globalThis.sessionStorage || null; } catch { return null; } };

/** The code in a link, or '' when it is not one. */
export function codeFromLink(search) {
  try { return normalizePromoCode(new URLSearchParams(search).get('code')); } catch { return ''; }
}

/** The link an instructor sends: it opens the book with the code already filled in. */
export const bookLink = (origin, bookId, code) => `${origin}/courses/${encodeURIComponent(bookId)}?code=${encodeURIComponent(code)}`;

export function saveBookCode(bookId, code, store = storage()) {
  try { store?.setItem(KEY, JSON.stringify({ bookId, code })); } catch { /* private mode: the code can still be typed */ }
}

/** { bookId, code } or null. */
export function savedBookCode(store = storage()) {
  try {
    const saved = JSON.parse(store?.getItem(KEY) || 'null');
    return saved && typeof saved.bookId === 'string' && codeFromLink(`code=${encodeURIComponent(saved.code)}`) ? saved : null;
  } catch { return null; }
}

/** The saved code for this book, in any of its languages, or ''. */
export function codeForBook(book, store = storage()) {
  const saved = savedBookCode(store);
  return saved && (saved.bookId === book.id || (book.editions || []).some(edition => edition.id === saved.bookId)) ? saved.code : '';
}

export function forgetBookCode(store = storage()) {
  try { store?.removeItem(KEY); } catch { /* nothing kept */ }
}
