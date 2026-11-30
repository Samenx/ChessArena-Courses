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
