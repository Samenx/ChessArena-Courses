import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_LIMITS, DEFAULT_PLANS, botLimit, normalizeLimits, normalizePlans, planLabel, planName, savings } from './plans.js';
import { translate } from '../i18n.arabic.js';

test('plans: defaults, the old single price, and validation', () => {
  assert.deepEqual(normalizePlans({}), DEFAULT_PLANS.map(p => ({ ...p })));
  assert.deepEqual(normalizePlans({ price: 7, days: 30 }), [{ id: 'd30', days: 30, price: 7, featured: false }]);
  const plans = normalizePlans({ plans: [{ days: 365, price: 40 }, { days: 30, price: '5.005' }, { days: 90, price: 12, featured: true }] });
  assert.deepEqual(plans.map(p => p.id), ['d30', 'd90', 'd365']);
  assert.equal(plans[0].price, 5.01);
  assert.throws(() => normalizePlans({ plans: [] }), /at least one/);
  assert.throws(() => normalizePlans({ plans: [{ days: 30, price: 1 }, { days: 30, price: 2 }] }), /same length/);
  assert.throws(() => normalizePlans({ plans: [{ days: 0, price: 1 }] }), /1 to 366/);
  assert.throws(() => normalizePlans({ plans: Array.from({ length: 5 }, (_, i) => ({ days: i + 1, price: 1 })) }), /At most 4/);
  const twoFeatured = normalizePlans({ plans: [{ days: 30, price: 5, featured: true }, { days: 90, price: 12, featured: true }] });
  assert.deepEqual(twoFeatured.map(p => p.featured), [true, false]);
});

test('plan names in English and Arabic', () => {
  assert.equal(planName(30), 'Monthly');
  assert.equal(planLabel(45), '45 days');
  assert.equal(planLabel(365, (s, p) => translate(s, 'ar', p)), 'سنوي');
  assert.equal(planLabel(90, (s, p) => translate(s, 'ar', p)), '3 أشهر');
  assert.equal(planLabel(45, (s, p) => translate(s, 'ar', p)), '45 يومًا');
});

test('savings are measured against the shortest plan', () => {
  const plans = normalizePlans({});
  assert.deepEqual(plans.map(p => savings(p, plans)), [0, 20, 34]);
  assert.equal(savings({ days: 60, price: 9.8 }, plans), 0); // 2% is not worth a badge
});

test('bots per account: 1 free, 3 on Pro, 10 on Premium and for admins', () => {
  assert.equal(botLimit({}), 1);
  assert.equal(botLimit({ subscription: { tier: 'pro' } }), 3);
  assert.equal(botLimit({ subscription: { tier: 'premium' } }), 10);
  assert.equal(botLimit({ admin: true }), 10);
  const limits = normalizeLimits({ proBots: 2, maxBots: 7 });
  assert.equal(botLimit({ subscription: { tier: 'pro' }, limits }), 2);
  assert.equal(botLimit({ subscription: { tier: 'premium' }, limits }), 7);
  assert.equal(normalizeLimits({ maxBots: 10 }).proBots, DEFAULT_LIMITS.proBots, 'settings saved before Pro had its own limit keep 3');
});
