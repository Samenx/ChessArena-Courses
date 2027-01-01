import test from 'node:test';
import assert from 'node:assert/strict';
import { noticeText } from './instructorPage.js';

test('notifications to instructors, in both languages', () => {
  for (const kind of ['request', 'review', 'member', 'bookPublished', 'bookChanges']) {
    const params = { book: 'Forks', room: 'Sunday', student: 'Lina', stars: 4 };
    const [en, ar] = ['en', 'ar'].map(language => noticeText(kind, params, language));
    for (const text of [en, ar]) assert.doesNotMatch(text.title + text.body, /[{}]/);
    assert.match(ar.title, /[\u0600-\u06ff]/, kind);
    assert.match(en.body, kind.startsWith('book') ? /Forks/ : /Lina/);
  }
});
