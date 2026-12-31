import test from 'node:test';
import assert from 'node:assert/strict';
import { bookMessage, chatLink, feeMessage, normalizeSellerWhatsapp } from './whatsapp.js';
import { soldByInstructor } from './instructor.js';
import { DEFAULT_CURRENCY, normalizeCurrency } from './money.js';

const JOD = normalizeCurrency({ code: 'JOD' }) || DEFAULT_CURRENCY;
const url = 'https://arena.test/courses/b1';

test('the message to an instructor holds the title, the price and the link', () => {
  const text = bookMessage({ title: 'The Vienna', price: 12, url }, JOD);
  assert.match(text, /The Vienna/);
  assert.match(text, /12/);
  assert.ok(text.endsWith(url));
  assert.doesNotMatch(text, /Code/);
  const arabic = bookMessage({ title: 'The Vienna', price: 12, url }, JOD, 'ar');
  assert.match(arabic, /السعر/);
  assert.ok(arabic.endsWith(url));
});

test('with a code it holds the code and the lower price', () => {
  const text = bookMessage({ title: 'The Vienna', price: 9, code: 'HALF', url }, JOD);
  assert.match(text, /Code: HALF/);
  assert.match(text, /Price with the code: .*9/);
  assert.match(bookMessage({ title: 'x', price: 9, code: 'HALF', url }, JOD, 'ar'), /HALF/);
});

test('an instructor number needs its country code', () => {
  assert.equal(normalizeSellerWhatsapp('+962 79 123 4567'), '962791234567');
  assert.equal(normalizeSellerWhatsapp('00962791234567'), '962791234567');
  assert.equal(normalizeSellerWhatsapp('0791234567'), '');
  assert.equal(normalizeSellerWhatsapp('hello'), '');
});

test('a chat link carries the whole message, and is empty without a number', () => {
  const link = chatLink('+962791234567', feeMessage('A & B', '$10'));
  assert.ok(link.startsWith('https://wa.me/962791234567?text='));
  assert.equal(decodeURIComponent(link.split('text=')[1]), feeMessage('A & B', '$10'));
  assert.equal(chatLink('', 'x'), '');
});

test('only a paid book by an instructor is sold by the instructor', () => {
  assert.equal(soldByInstructor({ byInstructor: true, price: 5 }), true);
  assert.equal(soldByInstructor({ byInstructor: true, price: 0 }), false);
  assert.equal(soldByInstructor({ price: 5 }), false);
});

test('the link an instructor sends to a student who paid', async () => {
  const { giftMessage, shareLink } = await import('./whatsapp.js');
  const url = 'https://chess.test/courses/b1?code=BOOK-ABC';
  for (const language of ['en', 'ar']) {
    const message = giftMessage({ title: 'The Vienna & more', url }, language);
    assert.ok(message.includes('The Vienna & more') && message.endsWith(url));
    const link = new URL(shareLink(message));
    assert.equal(link.host, 'wa.me');
    assert.equal(link.searchParams.get('text'), message, 'nothing is lost in the address');
  }
});
