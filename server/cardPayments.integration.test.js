/**
 * Card payments, end to end: a real server, a THROWAWAY database and a fake Polar that signs its webhooks.
 * Skipped unless TEST_DATABASE_URL is set. Never point it at a database you care about.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { Webhook } from 'standardwebhooks';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DB = process.env.TEST_DATABASE_URL;
const port = 3500 + Math.floor(Math.random() * 240);
const base = `http://127.0.0.1:${port}`;
const adminEmail = 'integration-admin@example.test';
const adminPassword = 'integration-password-123';
const SECRET = `whsec_${Buffer.from('integration-test-secret-key!').toString('base64')}`;
const DAY = 86_400_000;

async function call(method, url, { cookie = '', body, at = base } = {}) {
  const response = await fetch(at + url, {
    method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, data: await response.json().catch(() => null), cookie: (response.headers.get('set-cookie') || '').split(';')[0] };
}

test('card payments through Polar', { skip: !DB && 'set TEST_DATABASE_URL to a throwaway database' }, async t => {
  const stamp = Date.now();
  const checkouts = new Map(), orders = new Map();
  const polar = http.createServer((req, res) => {
    let raw = ''; req.on('data', chunk => { raw += chunk; });
    req.on('end', () => {
      assert.equal(req.headers.authorization, 'Bearer polar_oat_test');
      const reply = (status, data) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
      if (req.method === 'POST' && req.url === '/v1/checkouts/') {
        const id = `chk_${stamp}n${checkouts.size}`;
        checkouts.set(id, JSON.parse(raw));
        return reply(201, { id, url: `https://sandbox.polar.sh/checkout/${id}` });
      }
      const order = /^\/v1\/orders\/([^/]+)$/.exec(req.url);
      if (req.method === 'GET' && order) return orders.has(order[1]) ? reply(200, { id: order[1], checkout_id: orders.get(order[1]) }) : reply(404, { detail: 'Not found' });
      reply(500, {});
    });
  });
  await new Promise(resolve => polar.listen(0, '127.0.0.1', resolve));
  const env = {
    ...process.env, NODE_ENV: 'test', APP_URL: '', DATABASE_URL: DB, API_HOST: '127.0.0.1', ADMIN_EMAIL: adminEmail, ADMIN_PASSWORD: adminPassword, SMTP_URL: '', PAYMENTS_MODE: 'disabled', GUESS_ELO_FETCH: 'off',
    POLAR_ENVIRONMENT: 'sandbox', POLAR_ACCESS_TOKEN: 'polar_oat_test', POLAR_WEBHOOK_SECRET: SECRET, POLAR_PRODUCT_COURSES: 'prd_courses', POLAR_PRODUCT_PASSES: 'prd_passes', POLAR_API_BASE: `http://127.0.0.1:${polar.address().port}`,
  };
  execFileSync(process.execPath, ['db/setup.js'], { cwd: root, env, stdio: 'ignore' });
  const db = new pg.Pool({ connectionString: DB });
  const servers = [];
  let currency = null;
  t.after(async () => {
    for (const server of servers) server.kill();
    if (currency) await db.query("UPDATE app_settings SET value=$1::jsonb WHERE key='currency'", [JSON.stringify(currency)]);
    await db.end();
    polar.closeAllConnections(); polar.close();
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
  const clientId = `polar-test-${stamp}`;
  const fill = async (cookie, ids) => { for (const bookId of ids) assert.equal((await call('POST', '/api/cart', { cookie, body: { clientId, bookId } })).status, 200); };
  const checkout = (cookie, body) => call('POST', '/api/card/checkout', { cookie, body });

  let hookNumber = 0;
  const post = async (event, { secret = SECRET, at = base, when = new Date(), headers = {}, sign = true } = {}) => {
    const raw = JSON.stringify(event), id = `msg_${stamp}_${hookNumber++}`;
    const signed = sign ? { 'webhook-id': id, 'webhook-timestamp': String(Math.floor(when / 1000)), 'webhook-signature': new Webhook(secret).sign(id, when, raw) } : {};
    return (await fetch(`${at}/api/card/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', ...signed, ...headers }, body: raw })).status;
  };
  let orderCount = 0;
  /** What Polar sends for a paid order: the checkout it was opened for, and what the buyer paid. */
  const paid = (checkoutId, over = {}) => {
    const sent = checkouts.get(checkoutId) || { amount: 100 };
    const id = over.id || `ord_${stamp}_${orderCount++}`;
    orders.set(id, checkoutId);
    return { type: 'order.paid', data: { id, status: 'paid', paid: true, checkout_id: checkoutId, currency: 'usd', subtotal_amount: sent.amount, total_amount: sent.amount, ...over } };
  };
  const orderOf = event => event.data.id;
  const refunded = (event, over = {}) => ({ type: 'order.refunded', data: { ...event.data, status: 'refunded', refunded_amount: event.data.total_amount, ...over } });
  const lost = (event, over = {}) => ({ type: 'dispute.updated', data: { id: `dsp_${orderOf(event)}`, status: 'lost', order_id: orderOf(event), amount: event.data.total_amount, ...over } });
  const sessionOf = r => new URL(r.data.url).pathname.split('/').pop();
  const subscription = async cookie => (await call('GET', '/api/bots/me', { cookie })).data.subscription;
  const daysLeft = sub => (new Date(sub.endsAt) - Date.now()) / DAY;
  const near = (value, expected) => assert.ok(Math.abs(value - expected) < 0.1, `about ${expected} days, got ${value}`);
  const buyPass = async (cookie, tier, planId) => { const r = await checkout(cookie, { kind: 'pass', tier, planId }); assert.equal(r.status, 201); const event = paid(sessionOf(r)); assert.equal(await post(event), 200); return event; };

  const buyer = await signup('cardbuyer'), other = await signup('cardother');
  let session, event;

  await t.test('checkout charges dollars for a dinar price, once, and unlocks nothing', async () => {
    assert.deepEqual((await call('GET', '/api/card/config')).data, { enabled: true });
    assert.equal((await checkout('', { kind: 'course' })).status, 401);
    assert.equal((await checkout(buyer, { kind: 'course' })).status, 400, 'empty cart');
    await fill(buyer, [one, two]);
    const r = await checkout(buyer, { kind: 'course' });
    assert.equal(r.status, 201);
    assert.equal(r.data.total, 17.05);
    session = sessionOf(r);
    const sent = checkouts.get(session);
    assert.deepEqual([sent.products, sent.amount, sent.currency, sent.allow_discount_codes], [['prd_courses'], 1705, 'usd', false]);
    assert.match(sent.success_url, new RegExp(`/cart\\?card=${r.data.id}$`));
    assert.equal(await owns(buyer, one), false);
    assert.equal((await call('GET', `/api/card/payments/${r.data.id}`, { cookie: buyer })).data.state, 'open');
    assert.equal((await call('GET', `/api/card/payments/${r.data.id}`, { cookie: other })).status, 404);
    assert.equal((await call('GET', '/api/orders', { cookie: buyer })).data.length, 0, 'an unpaid checkout leaves no order behind');
    event = paid(session);
    event.paymentId = r.data.id;
  });

  await t.test('only a fresh webhook signed by Polar unlocks', async () => {
    assert.equal(await post(event, { secret: `whsec_${Buffer.from('another-secret-key-of-polar').toString('base64')}` }), 401);
    assert.equal(await post(event, { when: new Date(Date.now() - 600_000) }), 401);
    assert.equal(await post(event, { sign: false }), 401);
    assert.equal(await owns(buyer, one), false);
    assert.equal(await post(paid('chk_someoneelse')), 200, 'not ours: accepted and ignored');

    assert.deepEqual(await Promise.all([post(event), post(event)]), [200, 200], 'delivered twice at once');
    assert.equal(await owns(buyer, one), true);
    assert.equal(await owns(buyer, two), true);
    const orders = (await call('GET', '/api/orders', { cookie: buyer })).data;
    assert.equal(orders.length, 1);
    assert.deepEqual([orders[0].status, orders[0].currency, orders[0].amount], ['paid', 'USD', 17.05]);
    assert.deepEqual((await call('GET', `/api/cart?clientId=${clientId}`, { cookie: buyer })).data, []);
    assert.equal((await call('GET', `/api/card/payments/${event.paymentId}`, { cookie: buyer })).data.state, 'granted');
    // a secret made before September 2026 is the whole text, not the part after whsec_
    const old = paid(session);
    assert.equal(await post(old, { secret: Buffer.from(SECRET).toString('base64') }), 200);
  });

  await t.test('a part of the price paid back keeps access, everything takes it back', async () => {
    assert.equal(await post(refunded(event, { status: 'partially_refunded', refunded_amount: 100 })), 200);
    assert.equal(await owns(buyer, one), true);
    assert.equal(await post(lost(event, { status: 'needs_response' })), 200);
    assert.equal(await post(lost(event, { status: 'won' })), 200);
    assert.deepEqual([await owns(buyer, one), await owns(buyer, two)], [true, true]);
    assert.equal(await post(refunded(event)), 200);
    assert.equal(await post(refunded(event)), 200, 'sent twice, counted once');
    assert.deepEqual([await owns(buyer, one), await owns(buyer, two)], [false, false]);
    assert.equal((await call('GET', '/api/orders', { cookie: buyer })).data[0].status, 'refunded');
    assert.equal(await post(event), 200);
    assert.equal(await owns(buyer, one), false, 'a late delivery does not bring it back');
  });

  await t.test('paid twice by mistake: refunding one payment keeps the course, a lost dispute on the other does not', async () => {
    await fill(other, [one]);
    const first = await checkout(other, { kind: 'course' }), again = await checkout(other, { kind: 'course' });
    assert.equal(sessionOf(first), sessionOf(again), 'the same thing asked twice opens one checkout, which is paid once');
    assert.equal(first.data.id, again.data.id);
    await fill(other, [two]);
    const a = paid(sessionOf(first)), b = paid(sessionOf(await checkout(other, { kind: 'course' })));
    await post(a); await post(b);
    await post(refunded(a));
    assert.equal(await owns(other, one), true);
    // Polar's dispute event does not name the checkout: the server asks Polar
    assert.equal(await post(lost(b)), 200);
    assert.equal(await owns(other, one), false);
  });

  await t.test('events out of order, and a payment that does not match', async () => {
    const user = await signup('cardorder');
    await fill(user, [one, two]);
    const early = paid(sessionOf(await checkout(user, { kind: 'course' })));
    assert.equal(await post(refunded(early)), 200);
    await post(early);
    assert.equal(await owns(user, one), false, 'refunded before the payment event came');
    const cheapSession = sessionOf(await checkout(user, { kind: 'course' }));
    const cheap = paid(cheapSession, { subtotal_amount: 100, total_amount: 100 });
    assert.equal(await post(cheap), 200);
    assert.equal(await owns(user, one), false);
    const { data } = await call('GET', '/api/admin/card-payments', { cookie: admin });
    assert.equal(data.payments.find(p => p.paymentId === cheap.data.id).state, 'review');
    assert.equal((await call('GET', '/api/admin/card-payments', { cookie: user })).status, 403);
    // tax on top of the price is fine: the price before tax is what counts
    const taxed = sessionOf(await checkout(user, { kind: 'course' }));
    assert.equal(await post(paid(taxed, { total_amount: 99999 })), 200);
    assert.equal(await owns(user, one), true, 'the price before tax was paid');
  });

  await t.test('a promo code lowers the card price and is used up by the payment', async () => {
    const user = await signup('cardpromo'), code = `CARD${stamp}`;
    assert.equal((await call('POST', '/api/admin/promos', { cookie: admin, body: { code, type: 'percent', value: 50, bookId: two, active: true, appliesTo: 'courses' } })).status, 201);
    await fill(user, [one, two]);
    const r = await checkout(user, { kind: 'course', promoCode: code });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.equal(checkouts.get(sessionOf(r)).amount, 1352);
    await post(paid(sessionOf(r)));
    assert.equal(await owns(user, two), true);
    assert.equal((await call('POST', '/api/promo/check', { cookie: user, body: { code, clientId } })).status, 409);
  });

  const reviewNote = async event => (await call('GET', '/api/admin/card-payments', { cookie: admin })).data.payments.find(p => p.paymentId === orderOf(event));

  await t.test('one code, two open checkouts: only the first payment gets the discount, the other waits for an admin', async () => {
    const user = await signup('cardtwice'), code = `ONCE${stamp}`;
    await call('POST', '/api/admin/promos', { cookie: admin, body: { code, type: 'percent', value: 90, active: true, appliesTo: 'courses' } });
    await fill(user, [one]);
    const a = paid(sessionOf(await checkout(user, { kind: 'course', promoCode: code })));
    await call('DELETE', `/api/cart/${one}?clientId=${clientId}`, { cookie: user });
    await fill(user, [two]);
    const b = paid(sessionOf(await checkout(user, { kind: 'course', promoCode: code })));
    assert.deepEqual(await Promise.all([post(a), post(b)]), [200, 200]);
    assert.equal(Number(await owns(user, one)) + Number(await owns(user, two)), 1);
    const notes = [await reviewNote(a), await reviewNote(b)];
    assert.deepEqual(notes.map(p => p.state).sort(), ['granted', 'review']);
    assert.equal(notes.find(p => p.state === 'review').note, 'code');
    assert.equal((await db.query('SELECT used_count AS n FROM promo_codes WHERE code=$1', [code])).rows[0].n, 1);
    await fill(user, [await owns(user, one) ? two : one]); // either payment may win: the cart holds the book they still miss
    assert.equal((await checkout(user, { kind: 'course', promoCode: code })).status, 409);
  });

  await t.test('paying again for a course that is already there is not silently kept', async () => {
    const user = buyer;
    await fill(user, [one]);
    const a = paid(sessionOf(await checkout(user, { kind: 'course' })));
    await db.query("UPDATE card_payments SET created_at=NOW()-INTERVAL '1 hour' WHERE state='open'");
    const b = paid(sessionOf(await checkout(user, { kind: 'course' })));
    assert.notEqual(a.data.checkout_id, b.data.checkout_id, 'an old checkout is not offered again');
    await post(a); await post(b);
    const second = await reviewNote(b);
    assert.deepEqual([second.state, second.note], ['review', 'owned']);
    await post(refunded(b));
    assert.equal(await owns(user, one), true, 'refunding the extra payment keeps the course');
  });

  await t.test('two plans paid at the same moment follow each other', async () => {
    const { plans } = (await call('GET', '/api/bot-settings')).data, user = other;
    const a = paid(sessionOf(await checkout(user, { kind: 'pass', tier: 'pro', planId: plans[0].id })));
    await db.query("UPDATE card_payments SET created_at=NOW()-INTERVAL '1 hour' WHERE state='open'");
    const b = paid(sessionOf(await checkout(user, { kind: 'pass', tier: 'pro', planId: plans[0].id })));
    await Promise.all([post(a), post(b)]);
    const { rows: [sum] } = await db.query("SELECT EXTRACT(EPOCH FROM MAX(ends_at)-NOW())/86400 AS days FROM bot_subscriptions s JOIN users u ON u.id=s.user_id WHERE u.email=$1", [`cardother-${stamp}@example.test`]);
    near(Number(sum.days), plans[0].days * 2);
  });

  await t.test('Pro and Premium: start on the webhook, end on a refund, and keep days paid for elsewhere', async () => {
    const { plans, premiumPlans } = (await call('GET', '/api/bot-settings')).data;
    const pro = plans[0], premium = premiumPlans[0];
    const a = await signup('cardpass');
    const r = await checkout(a, { kind: 'pass', tier: 'pro', planId: pro.id });
    assert.deepEqual(checkouts.get(sessionOf(r)).products, ['prd_passes']);
    assert.equal(await subscription(a), null);
    await post(paid(sessionOf(r)));
    near(daysLeft(await subscription(a)), pro.days);

    // upgrade: the Pro days move into Premium; refunding Premium gives them back as Pro
    const up = await buyPass(a, 'premium', premium.id);
    assert.equal((await subscription(a)).tier, 'premium');
    near(daysLeft(await subscription(a)), premium.days + pro.days);
    await post(refunded(up));
    assert.equal((await subscription(a)).tier, 'pro');
    near(daysLeft(await subscription(a)), pro.days);

    // upgrade, then refund the Pro: its days leave the Premium
    const b = await signup('cardpassb');
    const first = await buyPass(b, 'pro', pro.id);
    const second = await buyPass(b, 'premium', premium.id);
    await post(refunded(first));
    near(daysLeft(await subscription(b)), premium.days);
    await post(lost(second));
    assert.equal(await subscription(b), null);

    // a renewal bought early moves forward when the running period is refunded
    const c = await signup('cardpassc');
    const running = await buyPass(c, 'pro', pro.id);
    await buyPass(c, 'pro', pro.id);
    await post(refunded(running));
    near(daysLeft(await subscription(c)), pro.days);
  });

  await t.test('in production everything stays off, even with the sandbox settings', async () => {
    const live = `http://127.0.0.1:${port + 240}`;
    await start(port + 240, { NODE_ENV: 'production', APP_URL: live.replace('http:', 'https:'), COOKIE_SECURE: 'true', PORT: '', WEBSITE_SITE_NAME: '' });
    assert.deepEqual((await call('GET', '/api/card/config', { at: live })).data, { enabled: false });
    assert.equal((await call('POST', '/api/card/checkout', { at: live, cookie: buyer, body: { kind: 'course' } })).status, 503);
    assert.equal(await post(event, { at: live }), 503);
  });
});
