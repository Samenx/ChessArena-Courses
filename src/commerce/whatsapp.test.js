import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeWhatsapp, orderMessage, whatsappLink } from './whatsapp.js';
import { newReference } from '../../server/lib/orders.js';

const jod = { code: 'JOD', symbol: 'JD', position: 'after' };

test('WhatsApp numbers are reduced to the digits wa.me expects', () => {
  assert.equal(normalizeWhatsapp('+962 79 123 4567'), '962791234567');
  assert.equal(normalizeWhatsapp('00962791234567'), '962791234567');
  assert.equal(normalizeWhatsapp('12345'), '');
  assert.equal(normalizeWhatsapp(''), '');
});

test('references are short and avoid look-alike characters', () => {
  for (let i = 0; i < 200; i++) assert.match(newReference(), /^CA-[A-HJKMNP-Z2-9]{5}$/);
});

test('the course message lists the order, items, discount, total and account', () => {
  const text = orderMessage({ reference: 'CA-7K3QX', items: [{ title: 'The Vienna', price: 12 }, { title: 'Endgames', price: 8 }], discount: 2, total: 18, name: 'Sara', email: 's@x.jo' }, jod);
  assert.match(text, /Order: CA-7K3QX/);
  assert.match(text, /- The Vienna \(12\.00 JD\)/);
  assert.match(text, /Discount: -2\.00 JD/);
  assert.match(text, /Total: 18\.00 JD/);
  assert.match(text, /Account: Sara · s@x\.jo/);
});

test('bot subscriptions and Arabic read correctly, and the link is encoded', () => {
  const text = orderMessage({ reference: 'CA-AAAAA', days: 30, total: 5 }, jod, 'ar');
  assert.match(text, /رقم الطلب: CA-AAAAA/);
  assert.match(text, /اشتراك البوتات \(30 يوماً\)/);
  const url = whatsappLink('+962791234567', { reference: 'CA-AAAAA', days: 30, total: 5 }, jod, 'ar');
  assert.ok(url.startsWith('https://wa.me/962791234567?text='));
  assert.equal(decodeURIComponent(url.split('text=')[1]), text);
  assert.equal(whatsappLink('', { reference: 'x', total: 1 }, jod), '');
});
