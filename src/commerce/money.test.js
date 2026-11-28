import test from 'node:test';
import assert from 'node:assert/strict';
import { formatMoney, normalizeCurrency, setCurrency } from './money.js';

test('formats prices in the chosen currency', () => {
  assert.equal(formatMoney(19.99, { symbol: '$', position: 'before' }), '$19.99');
  assert.equal(formatMoney(15, { symbol: 'JD', position: 'after' }), '15.00 JD');
  setCurrency({ code: 'JOD' });
  assert.equal(formatMoney(7.5), '7.50 JD');
  setCurrency({ code: 'USD' });
  assert.equal(formatMoney(7.5), '$7.50');
});

test('validates the currency setting', () => {
  assert.deepEqual(normalizeCurrency({ code: 'eur' }), { code: 'EUR', symbol: '€', position: 'before' });
  assert.deepEqual(normalizeCurrency({ code: 'JOD', symbol: 'د.أ', position: 'after' }), { code: 'JOD', symbol: 'د.أ', position: 'after' });
  assert.throws(() => normalizeCurrency({ code: 'XYZ' }), /from the list/);
  assert.equal(normalizeCurrency(null).code, 'USD');
});
