import test from 'node:test';
import assert from 'node:assert/strict';
import { bookChecks, normalizeLessonNotes } from './bookChecks.js';

const text = 'A fork attacks two pieces at once, and the other player can only save one of them in a single move.';
const lesson = (id, explanation) => ({ id, title: 'L', content: [{ id: `s${id}`, type: 'text', title: '', explanation }] });
const book = (id, lessons, more = {}) => ({ id, title: id, description: 'What students will learn here', lessons, chapterList: [{ id: 'c', title: 'C', lessons }], ...more });

test('the same lesson in another book is found, in spite of ids, case and spaces', () => {
  const mine = book('mine', [lesson('1', text), lesson('2', 'Short')]);
  const other = book('other', [lesson('9', text.toUpperCase().replace(/ /g, '  ')), lesson('8', 'Short')]);
  const checks = bookChecks(mine, [mine, other, book('far', [lesson('7', `${text} Not quite.`)])]);
  assert.deepEqual(checks.copies, [{ id: 'other', title: 'other', lessons: 1 }]);
  assert.equal(checks.noDescription, false);
  assert.deepEqual(bookChecks({ ...mine, editionGroup: 'g' }, [{ ...other, editionGroup: 'g' }]).copies, [], 'its own translation');
});
test('empty lessons and a missing description', () => {
  const checks = bookChecks(book('b', [{ id: '1', title: 'L', content: [] }], { description: '' }), []);
  assert.deepEqual([checks.unfinished, checks.noDescription], [1, true]);
});
test('notes belong to lessons of the book', () => {
  assert.deepEqual(normalizeLessonNotes([{ lessonId: 'a', note: ' Fix ', more: 1 }], ['a']), [{ lessonId: 'a', note: 'Fix' }]);
  for (const bad of [[{ lessonId: 'b', note: 'x' }], [{ lessonId: 'a', note: ' ' }], [{ lessonId: 'a', note: 'x'.repeat(1001) }], 'x']) assert.throws(() => normalizeLessonNotes(bad, ['a']));
});
