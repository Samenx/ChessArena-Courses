import test from 'node:test';
import assert from 'node:assert/strict';
import { Webhook } from 'standardwebhooks';
import { createPolarClient, PolarError } from './polar.js';

const secret = `whsec_${Buffer.from('unit-test-secret-key-of-polar').toString('base64')}`;
const sandbox = { POLAR_ENVIRONMENT: 'sandbox', POLAR_ACCESS_TOKEN: 'polar_oat_x', POLAR_WEBHOOK_SECRET: secret, POLAR_PRODUCT_COURSES: 'prd_a', POLAR_PRODUCT_PASSES: 'prd_b' };

test('card payments need every setting, and the sandbox is never on in production', () => {
  const on = env => createPolarClient({ env }).enabled;
  assert.equal(on(sandbox), true);
  assert.equal(on({}), false);
  assert.equal(on({ ...sandbox, NODE_ENV: 'production' }), false);
  assert.equal(on({ ...sandbox, POLAR_ENVIRONMENT: 'production', NODE_ENV: 'production' }), true);
  assert.equal(on({ ...sandbox, POLAR_ENVIRONMENT: 'live' }), false);
  for (const name of Object.keys(sandbox)) assert.equal(on({ ...sandbox, [name]: '' }), false, name);
});

test('the test address is ignored in production', async () => {
  const seen = [];
  const fetcher = async url => { seen.push(url); return { ok: true, json: async () => ({ id: 'c', url: 'u' }) }; };
  const make = env => createPolarClient({ env: { ...sandbox, ...env }, fetcher });
  await make({ POLAR_API_BASE: 'http://127.0.0.1:9' }).createCheckout({ kind: 'course', cents: 100, reference: 'r' });
  await make({ POLAR_ENVIRONMENT: 'production', NODE_ENV: 'production', POLAR_API_BASE: 'http://127.0.0.1:9' }).createCheckout({ kind: 'pass', cents: 100, reference: 'r' });
  assert.deepEqual(seen, ['http://127.0.0.1:9/v1/checkouts/', 'https://api.polar.sh/v1/checkouts/']);
});

test('a checkout names the product, the price in cents and the way back', async () => {
  let call;
  const fetcher = async (url, options) => { call = { url, options, body: JSON.parse(options.body) }; return { ok: true, json: async () => ({ id: 'chk_1', url: 'https://polar.sh/pay' }) }; };
  const polar = createPolarClient({ env: sandbox, fetcher });
  assert.deepEqual(await polar.createCheckout({ kind: 'pass', cents: 1705, reference: 'ref', email: 'a@b.test', name: 'A', language: 'ar', successUrl: 'https://x/pricing?card=1', returnUrl: 'https://x/pricing' }), { id: 'chk_1', url: 'https://polar.sh/pay' });
  assert.equal(call.options.headers.authorization, 'Bearer polar_oat_x');
  assert.deepEqual([call.body.products, call.body.amount, call.body.currency, call.body.locale, call.body.allow_discount_codes, call.body.metadata], [['prd_b'], 1705, 'usd', 'ar', false, { reference: 'ref' }]);
  const failing = createPolarClient({ env: sandbox, fetcher: async () => ({ ok: false, status: 422, json: async () => ({ detail: 'bad' }) }) });
  await assert.rejects(failing.createCheckout({ kind: 'course', cents: 100, reference: 'r' }), PolarError);
  const empty = createPolarClient({ env: sandbox, fetcher: async () => ({ ok: true, json: async () => ({}) }) });
  await assert.rejects(empty.createCheckout({ kind: 'course', cents: 100, reference: 'r' }), PolarError);
});

test('an order is looked up by id, and an unknown one is null', async () => {
  const fetcher = async url => url.endsWith('/ord_1') ? { ok: true, json: async () => ({ checkout_id: 'chk_1' }) } : { ok: false, status: 404, json: async () => ({}) };
  const polar = createPolarClient({ env: sandbox, fetcher });
  assert.equal(await polar.checkoutOfOrder('ord_1'), 'chk_1');
  assert.equal(await polar.checkoutOfOrder('ord_2'), null);
});

test('a webhook must be signed with the secret, within five minutes, over the exact bytes', () => {
  const polar = createPolarClient({ env: sandbox });
  const raw = Buffer.from('{"type":"order.paid","data":{"id":"o"}}');
  const headers = (key = secret, when = new Date()) => ({ 'webhook-id': 'msg_1', 'webhook-timestamp': String(Math.floor(when / 1000)), 'webhook-signature': new Webhook(key).sign('msg_1', when, raw.toString()) });
  assert.equal(polar.readWebhook(raw, headers()).type, 'order.paid');
  assert.equal(polar.readWebhook(Buffer.from(`${raw} `), headers()), null);
  assert.equal(polar.readWebhook(raw, headers(`whsec_${Buffer.from('other-key-other-key-other').toString('base64')}`)), null);
  assert.equal(polar.readWebhook(raw, headers(secret, new Date(Date.now() - 600_000))), null);
  assert.equal(polar.readWebhook(raw, {}), null);
  // a secret made before September 2026 signs with the whole text as the key
  assert.equal(polar.readWebhook(raw, headers(Buffer.from(secret).toString('base64')))?.type, 'order.paid');
});
