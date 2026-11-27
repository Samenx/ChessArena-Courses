import test from 'node:test';
import assert from 'node:assert/strict';
import { discountOf, percentOff, pricingFields, salePrice } from './discount.js';

test('a percentage or a new price gives the sale price, never above the regular price', () => {
  assert.equal(salePrice(40, 'percent', 25), 30);
  assert.equal(salePrice(24.99, 'percent', 20), 19.99);
  assert.equal(salePrice(40, 'price', 29.5), 29.5);
  assert.equal(salePrice(40, 'price', 55), 40);
  assert.equal(salePrice(40, 'percent', 100), 0);
  assert.equal(salePrice(40, 'none', 10), 40);
});

test('saved fields keep the regular price only while there is a real discount', () => {
  assert.deepEqual(pricingFields(40, 'percent', 25), { price: 30, was: 40 });
  assert.deepEqual(pricingFields(40, 'percent', 0), { price: 40, was: null });
  assert.deepEqual(pricingFields(40, 'none', 25), { price: 40, was: null });
});

test('the editor state is rebuilt from the stored prices', () => {
  assert.deepEqual(discountOf({ price: 30, was: 40 }), { regular: 40, mode: 'percent', value: 25 });
  assert.deepEqual(discountOf({ price: 19.99, was: 24.99 }), { regular: 24.99, mode: 'percent', value: 20 });
  assert.deepEqual(discountOf({ price: 29.5, was: 40 }), { regular: 40, mode: 'price', value: 29.5 });
  assert.deepEqual(discountOf({ price: 40, was: null }), { regular: 40, mode: 'none', value: '' });
  assert.equal(percentOff({ price: 30, was: 40 }), 25);
  assert.equal(percentOff({ price: 40, was: 30 }), 0);
});

test('the server rejects bad prices and drops an "old price" that is not higher', async () => {
  const { normalizePricing } = await import('./discount.js');
  assert.deepEqual(normalizePricing({ price: '30', was: 40 }), { price: 30, was: 40 });
  assert.deepEqual(normalizePricing({ price: 40, was: 40 }), { price: 40, was: null });
  assert.deepEqual(normalizePricing({ price: 10, was: null }), { price: 10, was: null });
  assert.deepEqual(normalizePricing({}), {});
  assert.throws(() => normalizePricing({ price: -1 }), /price must be/);
  assert.throws(() => normalizePricing({ price: 'abc' }), /price must be/);
  assert.throws(() => normalizePricing({ price: 5, was: 'x' }), /regular price/);
});
