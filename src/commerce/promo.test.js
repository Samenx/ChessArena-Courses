import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPromo, describePromo, eligibleItems, normalizePromoInput, promoForCourses, promoProblem, subscriptionPromoProblem } from './promo.js';

test('a code limited to one course discounts only that course', () => {
  const promo = { type: 'percent', value: 50, bookId: 'b1' };
  const items = [{ id: 'b1', price: 20 }, { id: 'b2', price: 30 }];
  const eligible = eligibleItems(items, promo).reduce((n, i) => n + i.price, 0);
  assert.equal(eligible, 20);
  assert.deepEqual(applyPromo(50, promo, eligible), { subtotal: 50, discount: 10, total: 40 });
  assert.deepEqual(eligibleItems([{ id: 'b2', price: 30 }], promo), []);
  assert.deepEqual(applyPromo(50, { type: 'amount', value: 25 }, 20), { subtotal: 50, discount: 20, total: 30 });
  assert.equal(eligibleItems(items, { type: 'percent', value: 10 }).length, 2);
  assert.equal(eligibleItems([{ id: 'ar1', price: 20 }], promo, ['b1', 'ar1']).length, 1);
});

test('validates admin promo input', () => {
  assert.deepEqual(normalizePromoInput({ code: ' spring-25 ', type: 'percent', value: '25', maxUses: '10', expiresAt: '2030-01-01' }),
    { code: 'SPRING-25', type: 'percent', value: 25, expiresAt: '2030-01-01T00:00:00.000Z', maxUses: 10, active: true, appliesTo: 'courses', bookId: null, subTier: null, oneBook: false });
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

test('a code can cover courses, bot subscriptions, or both', () => {
  // a course stays only on course codes; a tier only on subscription codes
  const sub = normalizePromoInput({ code: 'BOTS', value: 20, appliesTo: 'subscriptions', subTier: 'premium', bookId: 'b1' });
  assert.equal(sub.bookId, null);
  assert.equal(sub.subTier, 'premium');
  assert.equal(normalizePromoInput({ code: 'BOTH', value: 20, appliesTo: 'all', subTier: 'pro' }).subTier, null);
  assert.equal(normalizePromoInput({ code: 'OLD', value: 20, appliesTo: 'nonsense' }).appliesTo, 'courses');

  assert.match(subscriptionPromoProblem({ appliesTo: 'courses' }, 'pro'), /is for courses/);
  assert.match(subscriptionPromoProblem({}, 'pro'), /is for courses/, 'codes from before the change stay course-only');
  assert.equal(subscriptionPromoProblem(sub, 'premium'), '');
  assert.equal(subscriptionPromoProblem(sub, 'pro'), 'This promo code only works for Premium plans.');
  assert.equal(subscriptionPromoProblem(sub, null), '', 'checked without a tier, the plans decide later');
  assert.equal(subscriptionPromoProblem({ appliesTo: 'all' }, 'pro'), '');

  assert.equal(promoForCourses({}), true);
  assert.equal(promoForCourses({ appliesTo: 'all' }), true);
  assert.equal(promoForCourses(sub), false);
  assert.equal(describePromo({ type: 'percent', value: 20, appliesTo: 'subscriptions', subTier: 'premium' }), '20% off Premium plans');
});

test('an any-one-course code discounts only the most expensive course in the cart', async () => {
  const { normalizeRewardInput, ownerProblem } = await import('./promo.js');
  const items = [{ id: 'a', price: 10 }, { id: 'b', price: 25 }, { id: 'c', price: 15 }];
  const promo = { type: 'percent', value: 100, oneBook: true };
  assert.deepEqual(eligibleItems(items, promo).map(i => i.id), ['b']);
  assert.deepEqual(applyPromo(50, promo, 25), { subtotal: 50, discount: 25, total: 25 });
  assert.equal(describePromo({ type: 'percent', value: 20, oneBook: true }), '20% off one course');
  // a code limited to one named course is never also "any one course"
  assert.equal(normalizePromoInput({ code: 'ONE20', value: 20, bookId: 'x', oneBook: true }).oneBook, false);
  assert.equal(normalizePromoInput({ code: 'ONE20', value: 20, oneBook: true }).oneBook, true);
  assert.equal(normalizePromoInput({ code: 'ONE20', value: 20, appliesTo: 'subscriptions', oneBook: true }).oneBook, false);

  assert.deepEqual(normalizeRewardInput({ bookId: 'b1', type: 'amount', value: '5', validDays: '30' }),
    { bookId: 'b1', type: 'amount', value: 5, targetBookId: null, oneBook: false, validDays: 30, active: true });
  assert.equal(normalizeRewardInput({ bookId: 'b1', value: 10, oneBook: true, targetBookId: 'b2' }).oneBook, false);
  assert.throws(() => normalizeRewardInput({ value: 10 }), /Choose the course/);
  assert.throws(() => normalizeRewardInput({ bookId: 'b1', value: 120 }), /at most 100%/);
  assert.throws(() => normalizeRewardInput({ bookId: 'b1', value: 10, validDays: 0 }), /Days valid/);

  assert.equal(ownerProblem({ ownerId: null }, 'u1'), '');
  assert.equal(ownerProblem({ ownerId: 'u1' }, 'u1'), '');
  assert.match(ownerProblem({ ownerId: 'u1' }, 'u2'), /another account/);
  assert.match(ownerProblem({ ownerId: 'u1' }, null), /Sign in/);
});
