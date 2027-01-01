import test from 'node:test';
import assert from 'node:assert/strict';
import { gettingStarted, handleFromName, instructorSteps, normalizeHandle, normalizeProfile } from './teaching.js';
import { bookReadiness as readiness } from '../courses/steps.js';

test('a profile keeps its own uploads and short texts only', () => {
  const photo = '/media/0b0e1c5e-7f43-4b2c-9a51-0d7f0d6a1c22.jpg';
  assert.deepEqual(normalizeProfile({ photo, title: ' FM ', bio: 'Hi' }), { photo, title: 'FM', bio: 'Hi' });
  for (const bad of [{ photo: 'https://x.test/a.jpg' }, { photo: 'javascript:1' }, { title: 'x'.repeat(121) }, { bio: {} }]) assert.throws(() => normalizeProfile(bad));
});

test('how far instructors get', () => {
  const people = [{ role: 'instructor', wrote: true, sent: true, published: true, sold: 1 }, { role: 'instructor', wrote: true }, { role: 'student', wrote: true, sold: 9 }];
  assert.deepEqual(instructorSteps(people).map(step => step.done), [2, 2, 1, 1, 1]);
});

test('the address of a page', () => {
  assert.equal(handleFromName('Rana Haddád'), 'rana-haddad');
  assert.equal(handleFromName('رنا حداد'), '');
  assert.equal(normalizeHandle(' Coach Rana_1 '), 'coach-rana-1');
  for (const bad of ['', 'ab', '-abc', 'a--b', 'رنا', 'x'.repeat(41), '../x1']) assert.throws(() => normalizeHandle(bad), undefined, bad);
});

test('the first steps tick themselves from the books', () => {
  const keys = list => list.filter(item => item.done).map(item => item.key);
  assert.deepEqual(keys(gettingStarted([], { readiness })), []);
  const lesson = { id: 'l', title: 'One', content: [{ id: 's', type: 'text', title: 'Hi', explanation: 'Hello' }] };
  const book = { id: 'b', title: 'Book', description: 'A long enough description', price: 5, status: 'draft', chapterList: [{ id: 'c', title: 'C', lessons: [lesson] }] };
  const list = gettingStarted([book], { readiness, previewed: true });
  assert.deepEqual(keys(list), ['lesson', 'preview', 'details']);
  assert.ok(list.some(item => item.key === 'whatsapp'), 'a paid book needs a number');
  assert.ok(!gettingStarted([{ ...book, price: 0 }], { readiness }).some(item => item.key === 'whatsapp'));
  assert.deepEqual(gettingStarted([{ ...book, status: 'published' }], { readiness }), []);
});
