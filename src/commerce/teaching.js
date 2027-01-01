/** Limits and the public profile of an instructor. Pure: used by the Studio and the server. */
export const MAX_DRAFTS = 10;
export const MAX_MEDIA_BYTES = 500 * 1024 * 1024;

const text = (value, max, name) => {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string' || value.trim().length > max) throw new Error(`${name} must be text of at most ${max} characters.`);
  return value.trim();
};

/** { photo, title, bio }. The photo is one of the site's own uploads. */
export function normalizeProfile(input = {}) {
  const photo = text(input.photo, 200, 'The photo');
  if (photo && !/^\/media\/[0-9a-f-]{36}\.(jpg|png|webp|gif)$/.test(photo)) throw new Error('Upload the photo first.');
  return { photo, title: text(input.title, 120, 'The title'), bio: text(input.bio, 3000, 'The bio') };
}

/** What a new instructor still has to do for their first book. [] when there is nothing left to show. */
export function gettingStarted(books, { whatsapp = '', hasProfile = false, previewed = false, readiness }) {
  if (books.some(b => b.status === 'published')) return [];
  const states = books.map(book => ({ book, state: readiness(book) }));
  const lesson = states.some(({ state }) => state.items.find(i => i.key === 'lessons')?.done);
  const best = [...states].sort((a, b) => b.state.items.filter(i => i.done).length - a.state.items.filter(i => i.done).length)[0];
  const described = states.some(({ state }) => state.items.find(i => i.key === 'description')?.done);
  const sent = books.some(b => b.reviewRequested);
  const paid = books.some(b => Number(b.price) > 0);
  const bookId = best?.book.id || null;
  return [
    { key: 'lesson', label: 'Make your first lesson', hint: 'The quickest way is a Lichess study or a PGN file you already have.', done: lesson, bookId },
    { key: 'preview', label: 'Read it as your student', hint: 'Open the book and press “Read as a student”.', done: previewed && lesson, bookId },
    { key: 'details', label: 'Describe the book and choose its price', hint: 'A book can be free. You can change the price before it is published.', done: described, bookId },
    { key: 'profile', label: 'Tell students who you are', hint: 'A photo, your chess title and a few words.', done: hasProfile },
    ...(paid ? [{ key: 'whatsapp', label: 'Add your WhatsApp number', hint: 'Students who want to buy the book write to you there.', done: Boolean(whatsapp) }] : []),
    { key: 'send', label: 'Send the book for review', hint: 'We read it, then publish it or tell you what to change.', done: sent, bookId },
  ];
}
