/**
 * Card payments, end to end: a real server, a THROWAWAY database and a fake Paddle that signs its webhooks.
 * Skipped unless TEST_DATABASE_URL is set. Never point it at a database you care about.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DB = process.env.TEST_DATABASE_URL;
const port = 3500 + Math.floor(Math.random() * 240);
const base = `http://127.0.0.1:${port}`;
const adminEmail = 'integration-admin@example.test';
const adminPassword = 'integration-password-123';
const SECRET = 'pdl_ntfset_test_secret';
const DAY = 86_400_000;

async function call(method, url, { cookie = '', body, at = base } = {}) {
  const response = await fetch(at + url, {
    method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, data: await response.json().catch(() => null), cookie: (response.headers.get('set-cookie') || '').split(';')[0] };
}

test('card payments through Paddle', { skip: !DB && 'set TEST_DATABASE_URL to a throwaway database' }, async t => {
  const stamp = Date.now();
  const transactions = new Map();
  const paddle = http.createServer((req, res) => {
    let raw = ''; req.on('data', chunk => { raw += chunk; });
    req.on('end', () => {
      if (req.url === '/ips') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"data":{"ipv4_cidrs":["34.237.3.244/32"]}}'); }
      assert.equal(req.headers.authorization, 'Bearer pdl_sdbx_apikey_test');
      const id = `txn_${stamp}n${transactions.size}`;
      transactions.set(id, JSON.parse(raw));
      res.writeHead(201, { 'content-type': 'application/json' }); res.end(JSON.stringify({ data: { id } }));
    });
  });
  await new Promise(resolve => paddle.listen(0, '127.0.0.1', resolve));
  const env = {
    ...process.env, NODE_ENV: 'test', APP_URL: '', DATABASE_URL: DB, API_HOST: '127.0.0.1', ADMIN_EMAIL: adminEmail, ADMIN_PASSWORD: adminPassword, SMTP_URL: '', PAYMENTS_MODE: 'disabled', GUESS_ELO_FETCH: 'off',
    PADDLE_ENV: 'sandbox', PADDLE_API_KEY: 'pdl_sdbx_apikey_test', PADDLE_CLIENT_TOKEN: 'test_client', PADDLE_WEBHOOK_SECRET: SECRET, PADDLE_API_BASE: `http://127.0.0.1:${paddle.address().port}`,
  };
  execFileSync(process.execPath, ['db/setup.js'], { cwd: root, env, stdio: 'ignore' });
  const db = new pg.Pool({ connectionString: DB });
  const servers = [];
  let currency = null;
  t.after(async () => {
    for (const server of servers) server.kill();
    if (currency) await db.query("UPDATE app_settings SET value=$1::jsonb WHERE key='currency'", [JSON.stringify(currency)]);
    await db.end();
    paddle.closeAllConnections(); paddle.close();
  });
  const start = async (onPort, extra = {}) => {
    const server = spawn(process.execPath, ['server/index.js'], { cwd: root, env: { ...env, API_PORT: String(onPort), ...extra }, stdio: process.env.TEST_VERBOSE ? 'inherit' : 'ignore' });
    servers.push(server);
    for (let i = 0; i < 80; i++) {
      try { if ((await fetch(`http://127.0.0.1:${onPort}/api/live`)).ok) return; } catch { /* starting */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error('The server did not start.');
  };
  await start(port);

  const signup = async name => (await call('POST', '/api/auth/signup', { body: { name, email: `${name}-${stamp}@example.test`, password: `${name}-password` } })).cookie;
  const admin = (await call('POST', '/api/auth/signin', { body: { email: adminEmail, password: adminPassword } })).cookie;
  currency = (await db.query("SELECT value FROM app_settings WHERE key='currency'")).rows[0]?.value || { code: 'USD', symbol: '$', position: 'before' };
  await db.query("INSERT INTO app_settings(key,value) VALUES('currency','{\"code\":\"JOD\",\"symbol\":\"JD\",\"position\":\"after\"}') ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value");

  const course = async (title, price) => {
    const { id } = (await call('POST', '/api/books', { cookie: admin, body: { title: `${title} ${stamp}`, price, status: 'draft' } })).data;
    await call('POST', `/api/books/${encodeURIComponent(id)}/lessons`, { cookie: admin, body: { title: 'Lesson', body: 'Paid', pgn: '1. e4 e5', content: [{ type: 'text', text: 'Paid' }] } });
    assert.equal((await call('PATCH', `/api/books/${encodeURIComponent(id)}`, { cookie: admin, body: { status: 'published' } })).status, 200);
    return id;
  };
  const [one, two] = [await course('Card one', 7.09), await course('Card two', 5)];
  const owns = async (cookie, id) => (await call('GET', '/api/books', { cookie })).data.find(b => b.id === id)?.owned;
  const clientId = `paddle-test-${stamp}`;
  const fill = async (cookie, ids) => { for (const bookId of ids) assert.equal((await call('POST', '/api/cart', { cookie, body: { clientId, bookId } })).status, 200); };
  const checkout = (cookie, body) => call('POST', '/api/paddle/checkout', { cookie, body });

  const post = async (event, { secret = SECRET, ts = Math.floor(Date.now() / 1000), at = base, headers = {} } = {}) => {
    const raw = JSON.stringify(event);
    const h1 = createHmac('sha256', secret).update(`${ts}:${raw}`).digest('hex');
    return (await fetch(`${at}/api/paddle/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'paddle-signature': `ts=${ts};h1=${h1}`, ...headers }, body: raw })).status;
  };
  /** What Paddle sends for a paid transaction. */
  const completed = (id, totals = {}) => {
    const { items } = transactions.get(id);
    return { event_type: 'transaction.completed', data: {
      id, status: 'completed', currency_code: 'USD', customer_id: 'ctm_01abc',
      items: items.map((item, i) => ({ quantity: 1, price: { ...item.price, id: `pri_${i}` } })),
      details: { totals: { total: String(items.reduce((n, item) => n + Number(item.price.unit_price.amount), 0)), ...totals }, line_items: items.map((_, i) => ({ id: `txnitm_${i}`, price_id: `pri_${i}` })) },
    } };
  };
  const adjustment = (id, over = {}) => ({ event_type: 'adjustment.updated', data: { id: `adj_${id}_${over.n || 0}`, action: 'refund', status: 'approved', type: 'full', transaction_id: id, totals: { total: '0' }, items: [], ...over } });
  const subscription = async cookie => (await call('GET', '/api/bots/me', { cookie })).data.subscription;
  const daysLeft = sub => (new Date(sub.endsAt) - Date.now()) / DAY;
  const near = (value, expected) => assert.ok(Math.abs(value - expected) < 0.1, `about ${expected} days, got ${value}`);
  const buyPass = async (cookie, tier, planId) => { const r = await checkout(cookie, { kind: 'pass', tier, planId }); assert.equal(r.status, 201); assert.equal(await post(completed(r.data.transactionId)), 200); return r.data.transactionId; };

  const buyer = await signup('cardbuyer'), other = await signup('cardother');
  let txn;

  await t.test('checkout charges dollars for a dinar price, once, and unlocks nothing', async () => {
    assert.equal((await call('GET', '/api/paddle/config')).data.clientToken, 'test_client');
    assert.equal((await checkout('', { kind: 'course' })).status, 401);
    assert.equal((await checkout(buyer, { kind: 'course' })).status, 400, 'empty cart');
    await fill(buyer, [one, two]);
    const r = await checkout(buyer, { kind: 'course' });
    assert.equal(r.status, 201);
    assert.equal(r.data.total, 17.05);
    txn = r.data.transactionId;
    const sent = transactions.get(txn);
    assert.equal(sent.currency_code, 'USD');
    assert.deepEqual(sent.items.map(item => [item.price.unit_price.amount, item.price.billing_cycle]), [['1000', null], ['705', null]]);
    assert.equal(await owns(buyer, one), false);
    assert.equal((await call('GET', `/api/paddle/payments/${txn}`, { cookie: buyer })).data.state, 'open');
    assert.equal((await call('GET', `/api/paddle/payments/${txn}`, { cookie: other })).status, 404);
    assert.equal((await call('GET', '/api/orders', { cookie: buyer })).data.length, 0, 'an unpaid checkout leaves no order behind');
  });

  await t.test('only a fresh webhook signed by Paddle unlocks', async () => {
    assert.equal(await post(completed(txn), { secret: 'guess' }), 401);
    assert.equal(await post(completed(txn), { ts: Math.floor(Date.now() / 1000) - 600 }), 401);
    assert.equal((await call('POST', '/api/paddle/webhook', { body: completed(txn) })).status, 401);
    assert.equal(await owns(buyer, one), false);
    const unknown = completed(txn); unknown.data.id = 'txn_someoneelse';
    assert.equal(await post(unknown), 200, 'not ours: accepted and ignored');

    assert.deepEqual(await Promise.all([post(completed(txn)), post(completed(txn))]), [200, 200], 'delivered twice at once');
    assert.equal(await owns(buyer, one), true);
    assert.equal(await owns(buyer, two), true);
    const orders = (await call('GET', '/api/orders', { cookie: buyer })).data;
    assert.equal(orders.length, 1);
    assert.deepEqual([orders[0].status, orders[0].currency, orders[0].amount], ['paid', 'USD', 17.05]);
    assert.deepEqual((await call('GET', `/api/cart?clientId=${clientId}`, { cookie: buyer })).data, []);
    assert.equal((await call('GET', `/api/paddle/payments/${txn}`, { cookie: buyer })).data.state, 'granted');
  });

  await t.test('refunds: waiting or part of a price keeps access, a whole course or everything takes it back', async () => {
    assert.equal(await post(adjustment(txn, { status: 'pending_approval' })), 200);
    assert.equal(await post(adjustment(txn, { n: 1, type: 'partial', totals: { total: '100' }, items: [{ item_id: 'txnitm_0', type: 'partial' }] })), 200);
    assert.equal(await owns(buyer, one), true);
    const whole = adjustment(txn, { n: 2, type: 'partial', totals: { total: '705' }, items: [{ item_id: 'txnitm_1', type: 'full' }] });
    assert.equal(await post(whole), 200);
    assert.equal(await post(whole), 200, 'sent twice, counted once');
    assert.deepEqual([await owns(buyer, one), await owns(buyer, two)], [true, false]);
    assert.equal(await post(adjustment(txn, { n: 3, type: 'partial', totals: { total: '900' } })), 200);
    assert.equal(await owns(buyer, one), false, 'the refunds reached the amount paid');
    assert.equal((await call('GET', '/api/orders', { cookie: buyer })).data[0].status, 'refunded');
    assert.equal(await post(completed(txn)), 200);
    assert.equal(await owns(buyer, one), false, 'a late delivery does not bring it back');
  });

  await t.test('paid twice by mistake: refunding one payment keeps the course', async () => {
    await fill(other, [one]);
    const [a, b] = [(await checkout(other, { kind: 'course' })).data.transactionId, (await checkout(other, { kind: 'course' })).data.transactionId];
    await post(completed(a)); await post(completed(b));
    await post(adjustment(a));
    assert.equal(await owns(other, one), true);
    await post(adjustment(b, { action: 'chargeback' }));
    assert.equal(await owns(other, one), false);
  });

  await t.test('events out of order, and a payment that does not match', async () => {
    const user = await signup('cardorder');
    await fill(user, [one, two]);
    const early = (await checkout(user, { kind: 'course' })).data.transactionId;
    assert.equal(await post(adjustment(early, { type: 'partial', totals: { total: '705' }, items: [{ item_id: 'txnitm_1', type: 'full' }] })), 500, 'Paddle will send it again');
    assert.equal(await post(adjustment(early, { n: 1 })), 200);
    await post(completed(early));
    assert.equal(await owns(user, one), false, 'refunded before the payment event came');
    const cheap = (await checkout(user, { kind: 'course' })).data.transactionId;
    assert.equal(await post(completed(cheap, { total: '100' })), 200);
    assert.equal(await owns(user, one), false);
    const { data } = await call('GET', '/api/admin/paddle-payments', { cookie: admin });
    assert.equal(data.payments.find(p => p.transactionId === cheap).state, 'review');
    assert.equal((await call('GET', '/api/admin/paddle-payments', { cookie: user })).status, 403);
  });

  await t.test('a promo code lowers the card price and is used up by the payment', async () => {
    const user = await signup('cardpromo'), code = `CARD${stamp}`;
    assert.equal((await call('POST', '/api/admin/promos', { cookie: admin, body: { code, type: 'percent', value: 50, bookId: two, active: true, appliesTo: 'courses' } })).status, 201);
    await fill(user, [one, two]);
    const r = await checkout(user, { kind: 'course', promoCode: code });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.deepEqual(transactions.get(r.data.transactionId).items.map(item => item.price.unit_price.amount), ['1000', '352']);
    assert.equal(r.data.customerId, null);
    await post(completed(r.data.transactionId));
    assert.equal((await checkout(user, { kind: 'pass', tier: 'pro', planId: 'd30' })).data.customerId, 'ctm_01abc', 'known to Paddle after paying');
    assert.equal(await owns(user, two), true);
    assert.equal((await call('POST', '/api/promo/check', { cookie: user, body: { code, clientId } })).status, 409);
  });

  await t.test('Pro and Premium: start on the webhook, end on a refund, and keep days paid for elsewhere', async () => {
    const { plans, premiumPlans } = (await call('GET', '/api/bot-settings')).data;
    const pro = plans[0], premium = premiumPlans[0];
    const a = await signup('cardpass');
    const r = await checkout(a, { kind: 'pass', tier: 'pro', planId: pro.id });
    assert.equal(await subscription(a), null);
    await post(completed(r.data.transactionId));
    near(daysLeft(await subscription(a)), pro.days);

    // upgrade: the Pro days move into Premium; refunding Premium gives them back as Pro
    const up = await buyPass(a, 'premium', premium.id);
    assert.equal((await subscription(a)).tier, 'premium');
    near(daysLeft(await subscription(a)), premium.days + pro.days);
    await post(adjustment(up));
    assert.equal((await subscription(a)).tier, 'pro');
    near(daysLeft(await subscription(a)), pro.days);

    // upgrade, then refund the Pro: its days leave the Premium
    const b = await signup('cardpassb');
    const first = await buyPass(b, 'pro', pro.id);
    const second = await buyPass(b, 'premium', premium.id);
    await post(adjustment(first));
    near(daysLeft(await subscription(b)), premium.days);
    await post(adjustment(second));
    assert.equal(await subscription(b), null);

    // a renewal bought early moves forward when the running period is refunded
    const c = await signup('cardpassc');
    const running = await buyPass(c, 'pro', pro.id);
    await buyPass(c, 'pro', pro.id);
    await post(adjustment(running));
    near(daysLeft(await subscription(c)), pro.days);
  });

  await t.test('live: webhooks only from the addresses Paddle lists', async () => {
    const at = `http://127.0.0.1:${port + 480}`;
    await start(port + 480, { PADDLE_ENV: 'live', PADDLE_API_KEY: 'pdl_live_apikey_test', PADDLE_CLIENT_TOKEN: 'live_client', TRUST_PROXY: 'true' });
    assert.deepEqual((await call('GET', '/api/paddle/config', { at })).data, { enabled: true, environment: 'live', clientToken: 'live_client' });
    const from = ip => post(completed(txn), { at, headers: { 'x-forwarded-for': ip } });
    assert.equal(await from('34.237.3.244:5123'), 200);
    assert.equal(await from('203.0.113.9'), 403);
    assert.equal(await from('34.237.3.244, 203.0.113.9'), 403, 'an address the sender wrote does not count');
    assert.equal(await post(completed(txn), { at, secret: 'guess', headers: { 'x-forwarded-for': '34.237.3.244' } }), 401);
  });

  await t.test('in production everything stays off, even with the sandbox settings', async () => {
    const live = `http://127.0.0.1:${port + 240}`;
    await start(port + 240, { NODE_ENV: 'production', APP_URL: live.replace('http:', 'https:'), COOKIE_SECURE: 'true', PORT: '', WEBSITE_SITE_NAME: '' });
    assert.deepEqual((await call('GET', '/api/paddle/config', { at: live })).data, { enabled: false });
    assert.equal((await call('POST', '/api/paddle/checkout', { at: live, cookie: buyer, body: { kind: 'course' } })).status, 503);
    assert.equal(await post(completed(txn), { at: live }), 503);
  });
});
