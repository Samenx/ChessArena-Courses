import test from 'node:test';
import assert from 'node:assert/strict';
import { OUTLINE_KEYS, outlineChapters } from './outlines.js';

test('every outline has the same shape in both languages and no content of its own', () => {
  for (const key of OUTLINE_KEYS) {
    const en = outlineChapters(key, 'en'), ar = outlineChapters(key, 'ar');
    assert.deepEqual(en.map(c => c.lessons.length), ar.map(c => c.lessons.length), key);
    for (const chapter of [...en, ...ar]) for (const lesson of chapter.lessons) { assert.ok(lesson.title); assert.deepEqual(lesson.content, []); }
  }
  assert.equal(outlineChapters('toString'), null);
});
