import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createPaddleClient, verifySignature } from './paddle.js';
import { createPaddleIps } from './paddleIps.js';

const live = { PADDLE_ENV: 'live', PADDLE_API_KEY: 'pdl_live_apikey_x', PADDLE_CLIENT_TOKEN: 'live_x', PADDLE_WEBHOOK_SECRET: 'pdl_ntfset_x' };
const settings = { PADDLE_ENV: 'sandbox', PADDLE_API_KEY: 'pdl_sdbx_apikey_x', PADDLE_CLIENT_TOKEN: 'test_x', PADDLE_WEBHOOK_SECRET: 'pdl_ntfset_x' };

test('card payments need four settings from the same account, and the sandbox is never on in production', () => {
  const on = env => createPaddleClient({ env }).enabled;
  assert.equal(on(settings), true);
  assert.equal(on({}), false);
  assert.equal(on({ ...settings, NODE_ENV: 'production' }), false);
  assert.equal(on({ ...settings, PADDLE_ENV: 'live' }), false);
  assert.equal(on({ ...settings, PADDLE_API_KEY: 'pdl_live_apikey_x' }), false);
  assert.equal(on({ ...settings, PADDLE_CLIENT_TOKEN: 'live_x' }), false);
  assert.equal(on({ ...live, NODE_ENV: 'production' }), true);
  for (const name of Object.keys(live)) assert.equal(on({ ...live, [name]: settings[name] === live[name] ? '' : settings[name] }), false, `live with sandbox ${name}`);
  for (const name of Object.keys(settings)) assert.equal(on({ ...settings, [name]: '' }), false, name);
});

test('a webhook signature must match the body, the secret and the time', () => {
  const body = '{"event_type":"transaction.completed"}', now = 1_700_000_000_000, ts = now / 1000;
  const sign = (text, secret, at = ts) => createHmac('sha256', secret).update(`${at}:${text}`).digest('hex');
  const good = `ts=${ts};h1=${sign(body, 's')}`;
  assert.equal(verifySignature(Buffer.from(body), good, 's', { now }), true);
  assert.equal(verifySignature(body, `ts=${ts};h1=${'0'.repeat(64)};h1=${sign(body, 's')}`, 's', { now }), true, 'a secret being replaced');
  assert.equal(verifySignature(`${body} `, good, 's', { now }), false);
  assert.equal(verifySignature(body, good, 'other', { now }), false);
  assert.equal(verifySignature(body, good, '', { now }), false);
  assert.equal(verifySignature(body, good, 's', { now: now + 120_000 }), false);
  for (const header of ['', undefined, 'ts=;h1=', `ts=${ts}`, `h1=${sign(body, 's')}`, `ts=${ts};h1=zz`]) assert.equal(verifySignature(body, header, 's', { now }), false);
});

test('the transaction is a one-time payment in dollars', async () => {
  let sent;
  const fetcher = async (url, options) => { sent = { url, body: JSON.parse(options.body) }; return new Response('{"data":{"id":"txn_1"}}', { status: 201 }); };
  const id = await createPaddleClient({ env: settings, fetcher }).createTransaction({ lines: [{ id: 'a', title: 'A', cents: 987 }], paymentId: 'p', label: 'Course' });
  assert.equal(id, 'txn_1');
  assert.equal(sent.url, 'https://sandbox-api.paddle.com/transactions');
  assert.equal(sent.body.items[0].price.billing_cycle, null);
  assert.deepEqual(sent.body.items[0].price.unit_price, { amount: '987', currency_code: 'USD' });
});

test('live payments go to the live address, and production ignores the test address', async () => {
  const urls = [];
  const fetcher = async url => { urls.push(url); return new Response('{"data":{"id":"txn_1"}}', { status: 201 }); };
  await createPaddleClient({ env: { ...live, NODE_ENV: 'production', PADDLE_API_BASE: 'http://elsewhere' }, fetcher }).createTransaction({ lines: [], paymentId: 'p', label: 'Course' });
  assert.deepEqual(urls, ['https://api.paddle.com/transactions']);
});

test('webhooks are taken only from the addresses Paddle lists', async () => {
  let time = 0, calls = 0, cidrs = ['34.237.3.244/32'], down = true;
  const fetcher = async () => { calls++; if (down) throw new Error('down'); return Response.json({ data: { ipv4_cidrs: cidrs } }); };
  const allowed = createPaddleIps({ url: 'x', fetcher, now: () => time });
  assert.equal(await allowed('34.237.3.244'), null, 'the list was never read');
  down = false; time += 60_000;
  assert.equal(await allowed('34.237.3.244'), true);
  assert.equal(await allowed('::ffff:34.237.3.244'), true);
  for (const ip of ['34.237.3.245', 'unknown', '', '::1']) assert.equal(await allowed(ip), false, ip);
  assert.equal(calls, 2, 'strangers cannot make the server ask again and again');
  cidrs = ['1.2.3.4/32']; time += 60_000;
  assert.equal(await allowed('1.2.3.4'), true, 'a new address is found');
  assert.equal(await allowed('34.237.3.244'), false, 'a removed one is refused');
  down = true; time += 3_600_000;
  assert.equal(await allowed('1.2.3.4'), true, 'the last list is kept while Paddle does not answer');
});
