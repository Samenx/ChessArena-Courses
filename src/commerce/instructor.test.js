import test from 'node:test';
import assert from 'node:assert/strict';
import { earningOf, earningTotals, normalizePayout, normalizeShare, splitPaid } from './instructor.js';

test('splitPaid spreads a discount over the lines it covers', () => {
  assert.deepEqual(splitPaid([{ id: 'a', price: 30 }, { id: 'b', price: 10 }]), [30, 10]);
  assert.deepEqual(splitPaid([{ id: 'a', price: 30 }, { id: 'b', price: 10 }], 8), [24, 8]);
  // a code for one course takes nothing off the other
  assert.deepEqual(splitPaid([{ id: 'a', price: 30 }, { id: 'b', price: 10 }], 5, ['b']), [30, 5]);
  // rounding: the lines still add up to the total paid
  const paid = splitPaid([{ id: 'a', price: 9.99 }, { id: 'b', price: 9.99 }, { id: 'c', price: 9.99 }], 10);
  assert.equal(Math.round(paid.reduce((s, x) => s + x, 0) * 100), 2997 - 1000);
  // a discount bigger than the lines makes them free, never negative
  assert.deepEqual(splitPaid([{ id: 'a', price: 5 }], 50), [0]);
});

test('earningOf rounds down to the cent', () => {
  assert.equal(earningOf(29.99, 70), 20.99);
  assert.equal(earningOf(10, 0), 0);
  assert.equal(earningOf(10, 100), 10);
  assert.equal(earningOf(0, 70), 0);
});

test('normalizeShare accepts 0 to 100', () => {
  assert.equal(normalizeShare('70'), 70);
  assert.equal(normalizeShare(33.333), 33.33);
  assert.equal(normalizeShare(0), 0);
  for (const bad of [-1, 101, 'x', '', null]) assert.throws(() => normalizeShare(bad));
});

test('normalizePayout checks amount and currency', () => {
  assert.deepEqual(normalizePayout({ amount: '25.5', currency: 'jod', note: ' bank ' }), { amount: 25.5, currency: 'JOD', note: 'bank' });
  assert.throws(() => normalizePayout({ amount: 0, currency: 'USD' }));
  assert.throws(() => normalizePayout({ amount: 5, currency: 'US' }));
  assert.throws(() => normalizePayout({ amount: 5, currency: 'USD', note: 'x'.repeat(301) }));
});

test('earningTotals adds up per currency and subtracts payouts', () => {
  const totals = earningTotals(
    [{ currency: 'USD', paid: 29.99, earned: 20.99 }, { currency: 'USD', paid: 10, earned: 7 }, { currency: 'JOD', paid: 15, earned: 10.5 }],
    [{ currency: 'USD', amount: 20 }],
  );
  assert.deepEqual(totals, [
    { currency: 'USD', sales: 2, revenue: 39.99, earned: 27.99, paidOut: 20, owed: 7.99 },
    { currency: 'JOD', sales: 1, revenue: 15, earned: 10.5, paidOut: 0, owed: 10.5 },
  ]);
});
