import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePlayProductId, parsePass, passProductId, passProducts } from './playProducts.js';

test('pass product ids name the tier and the plan, and read back as tier and days', () => {
  assert.equal(passProductId('pro', 'd30'), 'pro_d30');
  assert.deepEqual(parsePass('premium_d90'), { tier: 'premium', days: 90 });
  assert.deepEqual(parsePass('pro_d365'), { tier: 'pro', days: 365 });
  for (const bad of ['course_vienna', 'pro_d0', 'pro_d999', 'gold_d30', 'pro_30', '', null]) assert.equal(parsePass(bad), null, String(bad));
});

test('a course product id is normalized, and the pass names are reserved', () => {
  assert.equal(normalizePlayProductId('  Course_Vienna  '), 'course_vienna');
  assert.equal(normalizePlayProductId(''), '');
  assert.equal(normalizePlayProductId(null), '');
  assert.throws(() => normalizePlayProductId('a'), /3 to 99/);
  assert.throws(() => normalizePlayProductId('course vienna'), /3 to 99/);
  assert.throws(() => normalizePlayProductId('pro_d30'), /reserved/);
});

test('one pass product per plan of each tier', () => {
  const list = passProducts({ plans: [{ id: 'd30', days: 30 }, { id: 'd90', days: 90 }], premiumPlans: [{ id: 'd30', days: 30 }] });
  assert.deepEqual(list.map(p => p.productId), ['pro_d30', 'pro_d90', 'premium_d30']);
  assert.deepEqual(list[1], { productId: 'pro_d90', tier: 'pro', planId: 'd90', days: 90 });
  assert.deepEqual(passProducts({}), []);
});
