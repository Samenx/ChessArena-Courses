/** What an update changes in a published book. Pure: compares two contents read by server/lib/bookCopy.js. */

const DETAILS = {
  author: 'Author', author_bio: 'About the instructor', description: 'Description', objectives: 'What students will learn', categories: 'Categories',
  level: 'Level', expected_hours: 'Expected hours to finish', badge: 'Completion badge', practice: 'Practice computer', free_puzzles: 'Free puzzles',
  cover: 'Cover', cover_image: 'Cover', cover_media_type: 'Cover', cover_design: 'Cover',
};
/** Objects as text with their keys in one order, so the same content always reads the same. */
const stable = value => JSON.stringify(value, (key, item) => (item && typeof item === 'object' && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : 1))) : item));
/** Nothing set yet, and the empty value a form saves for it, are the same. */
const plain = (key, value) => (value === '' || (key === 'practice' && !value?.enabled) ? null : value);
const same = (a, b) => stable(a ?? null) === stable(b ?? null);
const lessonsOf = content => content.chapters.flatMap(chapter => chapter.lessons.map(lesson => ({ ...lesson, chapterId: chapter.id })));
/** A lesson as the student reads it. Its stored content is made from its pages. */
const readable = ({ title, body, pgn, starting_fen, key_idea, pages, content, annotations }) => ({
  title, body, pgn, starting_fen, key_idea, annotations, ...(pages.length ? { pages: pages.map(({ title: name, blocks }) => ({ name, blocks })) } : { content }),
});

/**
 * { added, removed, changed: [{ id, title }], chapters, order, details: [label], any }.
 * `chapters`: chapters were added, removed or renamed. `order`: what stayed is in another order.
 */
export function bookChanges(before, after) {
  const [old, next] = [lessonsOf(before), lessonsOf(after)];
  const [oldById, nextById] = [new Map(old.map(l => [l.id, l])), new Map(next.map(l => [l.id, l]))];
  const brief = ({ id, title }) => ({ id, title });
  const added = next.filter(l => !oldById.has(l.id)).map(brief);
  const removed = old.filter(l => !nextById.has(l.id)).map(brief);
  const changed = next.filter(l => oldById.has(l.id) && !same(readable(oldById.get(l.id)), readable(l))).map(brief);
  const names = content => content.chapters.map(c => [c.id, c.title]).sort();
  const chapters = !same(names(before), names(after));
  const kept = (rows, other) => rows.filter(row => other.has(row.id)).map(row => row.id);
  const chapterIds = content => new Map(content.chapters.map(c => [c.id, c]));
  const order = !same(kept(old, nextById), kept(next, oldById)) || !same(kept(before.chapters, chapterIds(after)), kept(after.chapters, chapterIds(before)));
  const details = [...new Set(Object.keys(DETAILS).filter(key => !same(plain(key, before.book[key]), plain(key, after.book[key]))).map(key => DETAILS[key]))];
  return { added, removed, changed, chapters, order, details, any: Boolean(added.length || removed.length || changed.length || chapters || order || details.length) };
}
