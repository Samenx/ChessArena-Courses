import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanNote, exportNotes, hasText, mergeNotes, parseNotes } from './notes.js';

const note = (id, plan, updatedAt = 1) => ({ id, fen: '8/8/8/8/8/8/8/K6k w - - 0 1', strengths: '', weaknesses: '', plan, text: '', updatedAt });

test('notes survive an export and an import unchanged', () => {
  const notes = [note('a', 'Knight to d5, then f4'), note('b', 'Double rooks on the c-file', 5)];
  assert.deepEqual(parseNotes(exportNotes(notes)), notes);
});

test('empty notes and strange fields are dropped', () => {
  assert.equal(hasText(note('a', '  ')), false);
  assert.equal(cleanNote(note('a', ' ')), null);
  const cleaned = cleanNote({ ...note('a', 'plan'), secret: 'x', text: 42 });
  assert.equal('secret' in cleaned, false);
  assert.equal(cleaned.text, '');
});

test('a file that is not a notes file is refused with a plain message', () => {
  assert.throws(() => parseNotes('not json'), /not a notes file/);
  assert.throws(() => parseNotes(JSON.stringify({ kind: 'other', notes: [] })), /not a notes file/);
});

test('on import, the newer note of a position wins', () => {
  const have = [note('a', 'old', 10), note('b', 'mine', 50)];
  const incoming = [note('a', 'new', 20), note('b', 'older', 30), note('c', 'fresh', 1)];
  assert.deepEqual(mergeNotes(have, incoming).map(n => n.id), ['a', 'c']);
});
