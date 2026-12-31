import test from 'node:test';
import assert from 'node:assert/strict';
import { bookLink, codeForBook, codeFromLink, forgetBookCode, saveBookCode, savedBookCode } from './bookCode.js';

const memory = () => { const map = new Map(); return { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: k => map.delete(k) }; };

test('a book link carries its code', () => {
  const link = bookLink('https://chess.test', 'book 1', 'BOOK-ABC');
  assert.equal(link, 'https://chess.test/courses/book%201?code=BOOK-ABC');
  assert.equal(codeFromLink(new URL(link).search), 'BOOK-ABC');
  assert.equal(codeFromLink('?code=half50'), 'HALF50');
  for (const bad of ['', '?code=', '?code=a', '?code=<script>', `?code=${'A'.repeat(41)}`]) assert.equal(codeFromLink(bad), '');
});

test('the code is kept for its book only, in every language, until it is forgotten', () => {
  const store = memory();
  saveBookCode('en-1', 'HALF', store);
  assert.equal(codeForBook({ id: 'en-1' }, store), 'HALF');
  assert.equal(codeForBook({ id: 'ar-1', editions: [{ id: 'en-1' }] }, store), 'HALF');
  assert.equal(codeForBook({ id: 'other', editions: [] }, store), '');
  forgetBookCode(store);
  assert.equal(savedBookCode(store), null);
  store.setItem('ca-book-code', 'not json');
  assert.equal(savedBookCode(store), null);
  assert.equal(savedBookCode(null), null);
});
