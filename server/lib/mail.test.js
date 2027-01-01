import test from 'node:test';
import assert from 'node:assert/strict';
import { composeEmail } from './mail.js';

test('reset email carries the link in text and html, escaped', () => {
  const mail = composeEmail('reset', { link: 'https://x.test/?reset=a&b', name: '<Sam>', brand: 'Arena' });
  assert.match(mail.subject, /new password · Arena/);
  assert.match(mail.text, /https:\/\/x\.test\/\?reset=a&b/);
  assert.match(mail.html, /reset=a&amp;b/);
  assert.match(mail.html, /&lt;Sam&gt;/);
});

test('Arabic emails are right-to-left', () => {
  const mail = composeEmail('verify', { link: 'https://x.test', language: 'ar' });
  assert.match(mail.html, /dir="rtl"/);
  assert.match(mail.subject, /أكّد/);
});

test('an email about a book holds its title and the admin’s words, safely', () => {
  for (const language of ['en', 'ar']) {
    const mail = composeEmail('bookChanges', { link: 'https://chess.test/studio', name: 'Sami', language, title: 'The $& <Vienna>', message: 'Fix lesson 2\n<script>x</script>' });
    assert.ok(mail.text.includes('The $& <Vienna>') && mail.text.includes('Fix lesson 2\n<script>'));
    assert.ok(mail.html.includes('The $&amp; &lt;Vienna&gt;') && mail.html.includes('&lt;script&gt;'));
    assert.equal(mail.html.includes('<script>'), false);
    for (const kind of ['bookGiven', 'bookPublished', 'changeAccepted', 'changeRefused']) assert.ok(composeEmail(kind, { link: 'https://chess.test/', language, title: 'Vienna' }).text.includes('Vienna'));
  }
});
