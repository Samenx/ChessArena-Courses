import test from 'node:test';
import assert from 'node:assert/strict';
import { bookChanges } from './bookChanges.js';

const lesson = (id, text = 'a') => ({ id, title: `L${id}`, body: '', pgn: '', starting_fen: null, key_idea: '', annotations: {}, content: [], pages: [{ id: `p${id}`, title: '', blocks: [{ type: 'text', text }] }] });
const book = (chapters, details = {}) => ({ book: { description: 'x', ...details }, chapters });

test('the same content is no change, whatever the order of its keys', () => {
  const a = book([{ id: 'c', title: 'C', lessons: [lesson('1')] }]);
  const b = book([{ id: 'c', title: 'C', lessons: [{ ...lesson('1'), pages: [{ id: 'other', blocks: [{ text: 'a', type: 'text' }], title: '' }] }] }]);
  assert.equal(bookChanges(a, b).any, false);
});

test('lists what was added, removed, changed and moved', () => {
  const a = book([{ id: 'c', title: 'C', lessons: [lesson('1'), lesson('2'), lesson('3')] }]);
  const b = book([{ id: 'c', title: 'C', lessons: [lesson('3', 'new'), lesson('1'), lesson('4')] }], { description: 'y', cover: 'k', cover_image: 'z' });
  const changes = bookChanges(a, b);
  assert.deepEqual([changes.added, changes.removed, changes.changed].map(rows => rows.map(l => l.id)), [['4'], ['2'], ['3']]);
  assert.deepEqual([changes.order, changes.chapters, changes.details], [true, false, ['Description', 'Cover']]);
  assert.equal(bookChanges(a, book([{ id: 'c', title: 'D', lessons: a.chapters[0].lessons }])).chapters, true);
});
