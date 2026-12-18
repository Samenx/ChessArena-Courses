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

import { RATES_PER_USD, setDisplayCurrency, setCurrency as setSiteCurrency, formatMoney as fm } from './money.js';
import { detectCountry, currencyForCountry } from './region.js';

test('a visitor reads site prices in their own currency, and orders in another currency stay as they were', () => {
  setSiteCurrency({ code: 'JOD', symbol: 'JD', position: 'after' });
  setDisplayCurrency('SAR');
  assert.equal(fm(10), `${(10 / 0.709 * 3.75).toFixed(2)} SAR`);
  assert.equal(fm(10, { code: 'USD', symbol: '$', position: 'before' }), '$10.00');
  setDisplayCurrency('EGP');
  assert.equal(fm(1), `${Math.round(1 / 0.709 * 50)} EGP`);
  setDisplayCurrency('JOD');
  assert.equal(fm(10), '10.00 JD');
  setDisplayCurrency(null);
  assert.equal(fm(10), '10.00 JD');
  setDisplayCurrency('XXX');
  assert.equal(fm(10), '10.00 JD');
  assert.ok(Object.values(RATES_PER_USD).every(rate => rate > 0));
});

test('the country comes from the time zone, then the language', () => {
  assert.equal(detectCountry('Asia/Amman', []), 'JO');
  assert.equal(detectCountry('Europe/Paris', []), 'EU');
  assert.equal(detectCountry('America/New_York', ['en-US']), '');
  assert.equal(detectCountry('', ['ar-SA']), 'SA');
  assert.equal(currencyForCountry('EU'), 'EUR');
  assert.equal(currencyForCountry(''), 'USD');
});
