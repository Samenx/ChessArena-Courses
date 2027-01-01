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

const HANDLE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/** The last part of the address of an instructor's page: small Latin letters, numbers and dashes. */
export function normalizeHandle(value) {
  const handle = String(value ?? '').trim().toLowerCase().replace(/[\s_.]+/g, '-');
  if (handle.length < 3 || handle.length > 40 || !HANDLE.test(handle)) throw new Error('Use 3 to 40 English letters, numbers and dashes.');
  return handle;
}
/** An address from a name, or '' when the name has too few Latin letters (an Arabic name). */
export function handleFromName(name) {
  const handle = String(name || '').normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
  return handle.length >= 3 ? handle : '';
}

/** How far instructors get, for the admins: [{ key, label, done }], each step counted among everyone who teaches. */
export function instructorSteps(people) {
  const now = people.filter(person => person.role === 'instructor');
  const count = test => now.filter(test).length;
  const sold = person => person.sold > 0 || person.totals?.some(sum => sum.sales > 0);
  return [
    { key: 'joined', label: 'Joined', done: now.length },
    { key: 'wrote', label: 'Wrote a lesson', done: count(p => p.wrote) },
    { key: 'sent', label: 'Sent a book for review', done: count(p => p.sent) },
    { key: 'published', label: 'Have a published book', done: count(p => p.published) },
    { key: 'sold', label: 'Gave or sold a book', done: count(sold) },
  ];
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
