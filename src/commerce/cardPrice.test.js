import test from 'node:test';
import assert from 'node:assert/strict';
import { cardCurrencySupported, cardQuote, usdCents } from './cardPrice.js';

const sum = quote => quote.lines.reduce((n, line) => n + line.cents, 0);

test('dinars become dollars at the pegged rate, dollars stay as they are', () => {
  assert.equal(usdCents(7.09, 'JOD'), 1000);
  assert.equal(usdCents(5, 'JOD'), 705);
  assert.equal(usdCents(19.99, 'USD'), 1999);
  assert.equal(cardCurrencySupported('JOD'), true);
  assert.equal(cardCurrencySupported('EUR'), false);
  assert.equal(cardCurrencySupported('toString'), false);
});

test('a discount is spread over the items and the lines add up to the total', () => {
  const items = [{ id: 'a', price: 3.33 }, { id: 'b', price: 3.33 }, { id: 'c', price: 3.35 }];
  for (const discount of [0, 0.01, 1, 3.34, 9.99, 10.01, 50]) {
    const quote = cardQuote(items, { discount, code: 'JOD' });
    assert.equal(sum(quote), quote.total);
    assert.equal(quote.subtotal - quote.discount, quote.total);
    assert.ok(quote.lines.every(line => line.cents >= 0 && line.cents <= line.list));
  }
  assert.equal(cardQuote(items, { discount: 50, code: 'JOD' }).total, 0);
});

test('a code for one course only lowers that course', () => {
  const quote = cardQuote([{ id: 'a', price: 10 }, { id: 'b', price: 10 }], { discount: 5, code: 'USD', eligible: ['b'] });
  assert.deepEqual(quote.lines.map(line => line.cents), [1000, 500]);
});
