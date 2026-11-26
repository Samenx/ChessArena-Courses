import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPromo, normalizePromoInput, promoProblem } from './promo.js';

test('validates admin promo input', () => {
  assert.deepEqual(normalizePromoInput({ code: ' spring-25 ', type: 'percent', value: '25', maxUses: '10', expiresAt: '2030-01-01' }),
    { code: 'SPRING-25', type: 'percent', value: 25, expiresAt: '2030-01-01T00:00:00.000Z', maxUses: 10, active: true });
  assert.throws(() => normalizePromoInput({ code: 'x', value: 10 }), /3–40/);
  assert.throws(() => normalizePromoInput({ code: 'ABC', value: 120 }), /at most 100%/);
  assert.throws(() => normalizePromoInput({ code: 'ABC', value: 0 }), /more than zero/);
  assert.throws(() => normalizePromoInput({ code: 'ABC', value: 5, maxUses: 0 }), /at least 1/);
});

test('reports expired, used up and inactive codes', () => {
  const now = new Date('2026-06-01T00:00:00Z');
  assert.equal(promoProblem({ active: true, expiresAt: '2026-05-01T00:00:00Z' }, now), 'That promo code has expired.');
  assert.equal(promoProblem({ active: true, maxUses: 2, usedCount: 2 }, now), 'That promo code has been fully used.');
  assert.equal(promoProblem({ active: false }, now), 'That promo code is no longer active.');
  assert.equal(promoProblem({ active: true, maxUses: 2, usedCount: 1, expiresAt: '2027-01-01' }, now), '');
});

test('computes discounts without going below zero', () => {
  assert.deepEqual(applyPromo(40, { type: 'percent', value: 25 }), { subtotal: 40, discount: 10, total: 30 });
  assert.deepEqual(applyPromo(15, { type: 'amount', value: 20 }), { subtotal: 15, discount: 15, total: 0 });
  assert.deepEqual(applyPromo(19.99, { type: 'percent', value: 33 }), { subtotal: 19.99, discount: 6.6, total: 13.39 });
});
