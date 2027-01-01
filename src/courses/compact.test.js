import test from 'node:test';
import assert from 'node:assert/strict';
import { compactBooks, expandBooks } from './compact.js';

const block = { type: 'text', text: 'Hello' };
const open = { id: 'l1', title: 'Free', text: 'Hi', moves: '1. e4', note: '', fen: null, content: [block], pages: [{ id: 'p', title: '', position: 0, blocks: [block] }], isPreview: true };
const old = { id: 'l2', title: 'No pages', text: '', moves: '', note: 'n', fen: 'x', content: [block], pages: [], isPreview: false };
const locked = { id: 'l3', title: 'Locked', text: '', moves: '', note: '', fen: null, content: [], pages: [], isPreview: false, puzzleCount: 4 };
const book = { id: 'b', title: 'B', objectives: ['o'], lessons: [open, old, locked], chapterList: [{ id: 'c1', title: 'One', lessons: [open, old] }, { id: 'c2', title: 'Two', lessons: [locked] }] };

test('the course list comes back exactly as it was before it was made smaller', () => {
  const sent = JSON.parse(JSON.stringify(compactBooks([book])));
  assert.deepEqual(expandBooks(sent), [book]);
  assert.equal('lessons' in sent[0], false);
  assert.deepEqual(Object.keys(sent[0].chapterList[1].lessons[0]), ['id', 'title', 'isPreview', 'puzzleCount']);
  assert.equal('content' in sent[0].chapterList[0].lessons[0], false);
});
test('a list sent whole, and a course without lessons, still work', () => {
  assert.deepEqual(expandBooks([book]), [book]);
  assert.deepEqual(expandBooks([{ id: 'x' }]), [{ id: 'x', objectives: [], chapterList: [], lessons: [] }]);
});
