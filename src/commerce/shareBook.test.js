import test from 'node:test';
import assert from 'node:assert/strict';
import { bookAddress, qrRows, shareText } from './shareBook.js';

test('the words a coach shares', () => {
  const url = bookAddress('https://x.test', { id: 'a b' });
  assert.equal(url, 'https://x.test/courses/a%20b');
  for (const language of ['en', 'ar']) assert.ok(shareText({ title: 'Forks', free: false, hasSample: true, url }, language).endsWith(`\n${url}`));
  assert.match(shareText({ title: 'F', free: true, url }, 'en'), /free/);
  assert.doesNotMatch(shareText({ title: 'F', free: false, hasSample: false, url }, 'en'), /free/);
});
test('a QR code is square and has its corner marks', () => {
  const rows = qrRows('https://chessarenas.games/courses/forks');
  assert.ok(rows.length >= 21 && rows.every(row => row.length === rows.length));
  assert.deepEqual([rows[0].slice(0, 8), rows[1].slice(0, 7)], [[true, true, true, true, true, true, true, false], [true, false, false, false, false, false, true]]);
});
