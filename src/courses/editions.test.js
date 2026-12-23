import test from 'node:test';
import assert from 'node:assert/strict';
import { editionFor, localizeBooks, mainEdition, studioBooks } from './editions.js';

const en = { id: 'en', language: 'en', editionGroup: 'g', status: 'published' };
const ar = { id: 'ar', language: 'ar', editionGroup: 'g', status: 'published' };
const solo = { id: 'solo', language: 'en', editionGroup: null, status: 'published' };
const books = [solo, en, ar];

test('the shelf shows one card per course, in the app language', () => {
  assert.deepEqual(localizeBooks(books, 'en').map(b => b.id), ['solo', 'en']);
  assert.deepEqual(localizeBooks(books, 'ar').map(b => b.id), ['solo', 'ar']);
});

test('a draft translation is not shown to learners in place of a published course', () => {
  const draftAr = { ...ar, status: 'draft' };
  assert.deepEqual(localizeBooks([solo, en, draftAr], 'ar').map(b => b.id), ['solo', 'en']);
  assert.equal(editionFor(en, [en, draftAr], 'ar').id, 'en');
});

test('editionFor switches to the matching edition', () => {
  assert.equal(editionFor(en, books, 'ar').id, 'ar');
  assert.equal(editionFor(ar, books, 'en').id, 'en');
  assert.equal(editionFor(solo, books, 'ar').id, 'solo');
});

test('the Studio lists only the main edition', () => {
  assert.equal(mainEdition(ar, books).id, 'en');
  assert.deepEqual(studioBooks(books).map(b => b.id), ['solo', 'en']);
});

test('the English edition is the main one even when the Arabic one is listed first (same-instant import)', () => {
  const list = [solo, ar, en];
  assert.equal(mainEdition(en, list).id, 'en');
  assert.deepEqual(studioBooks(list).map(b => b.id), ['solo', 'en']);
  const arOnly = [{ id: 'a1', language: 'ar', editionGroup: 'h' }, { id: 'a2', language: 'ar', editionGroup: 'h' }];
  assert.equal(mainEdition(arOnly[1], arOnly).id, 'a1');
});
