/**
 * Google Play purchases and account deletion, end to end: a real server, a THROWAWAY database and a
 * fake Google (OAuth token + Play Developer API) on a local port.
 * Skipped unless TEST_DATABASE_URL is set. Never point it at a database you care about.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DB = process.env.TEST_DATABASE_URL;
const port = 3800 + Math.floor(Math.random() * 240); // stays below 4045, a port fetch refuses
const base = `http://127.0.0.1:${port}`;
// the same admin as integration.test.js: db/setup.js creates one only when there is none
const adminEmail = 'integration-admin@example.test';
const adminPassword = 'integration-password-123';
const PKG = 'com.example.chessapp';

/** Fake Google: purchases by token, and which are acknowledged, consumed or refunded. */
function fakeGoogle() {
  const purchases = new Map();
  const voided = [];
  const log = [];
  const server = http.createServer((req, res) => {
    const reply = (status, data) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
    let raw = '';
    req.on('data', chunk => { raw += chunk; });
    req.on('end', () => {
      const url = new URL(req.url, 'http://google');
      log.push(`${req.method} ${url.pathname}`);
      if (url.pathname === '/token') {
        const form = new URLSearchParams(raw);
        return form.get('assertion')?.split('.').length === 3 ? reply(200, { access_token: 'fake-access', expires_in: 3600 }) : reply(400, { error: 'invalid_grant' });
      }
      if (req.headers.authorization !== 'Bearer fake-access') return reply(401, { error: { message: 'unauthenticated' } });
      const prefix = `/androidpublisher/v3/applications/${PKG}`;
      if (!url.pathname.startsWith(prefix)) return reply(404, {});
      const rest = url.pathname.slice(prefix.length);
      if (rest === '/purchases/voidedpurchases') {
        // as Google does: a start 30 days back or more is refused
        const start = Number(new URL(req.url, 'http://play.test').searchParams.get('startTime'));
        if (!(start > Date.now() - 30 * 86_400_000)) return reply(400, { error: { message: `Start time [${start}] must be within [30] days of data.` } });
        return reply(200, { voidedPurchases: voided });
      }
      if (rest === '/oneTimeProducts/course_priced') return reply(200, { purchaseOptions: [
        { state: 'INACTIVE', regionalPricingAndAvailabilityConfigs: [{ regionCode: 'JO', availability: 'AVAILABLE', price: { currencyCode: 'JOD', units: '9' } }] },
        { state: 'ACTIVE', regionalPricingAndAvailabilityConfigs: [{ regionCode: 'US', availability: 'AVAILABLE', price: { currencyCode: 'USD', units: '8' } }, { regionCode: 'JO', availability: 'AVAILABLE', price: { currencyCode: 'JOD', units: '6', nanos: 160000000 } }] },
      ] });
      const m = /^\/purchases\/products\/([^/]+)\/tokens\/([^/:]+)(?::(acknowledge|consume))?$/.exec(rest);
      const p = m && purchases.get(decodeURIComponent(m[2]));
      if (!p || p.productId !== decodeURIComponent(m[1])) return reply(404, { error: { message: 'not found' } });
      if (m[3] === 'acknowledge') { p.acknowledgementState = 1; return reply(200, {}); }
      if (m[3] === 'consume') { p.consumptionState = 1; return reply(200, {}); }
      return reply(200, { purchaseState: p.purchaseState, acknowledgementState: p.acknowledgementState, consumptionState: p.consumptionState, orderId: p.orderId });
    });
  });
  const add = (token, productId, purchaseState = 0) => purchases.set(token, { productId, purchaseState, acknowledgementState: 0, consumptionState: 0, orderId: `GPA.${token}` });
  return { server, purchases, voided, log, add };
}

async function call(method, url, { cookie = '', body } = {}) {
  const response = await fetch(base + url, {
    method,
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const setCookie = response.headers.get('set-cookie') || '';
  const data = await response.json().catch(() => null);
  return { status: response.status, data, cookie: setCookie.split(';')[0] };
}

test('Google Play purchases and account deletion', { skip: !DB && 'set TEST_DATABASE_URL to a throwaway database' }, async t => {
  const google = fakeGoogle();
  await new Promise(resolve => google.server.listen(0, '127.0.0.1', resolve));
  t.after(() => google.server.close());
  const googleBase = `http://127.0.0.1:${google.server.address().port}`;
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const account = JSON.stringify({ client_email: 'play@test.iam.example', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }), token_uri: `${googleBase}/token` });
  const playEnv = { ANDROID_PACKAGE: PKG, GOOGLE_PLAY_SERVICE_ACCOUNT: account, PLAY_API_BASE: googleBase };
  const env = { ...process.env, ...playEnv, DATABASE_URL: DB, API_PORT: String(port), API_HOST: '127.0.0.1', ADMIN_EMAIL: adminEmail, ADMIN_PASSWORD: adminPassword, SMTP_URL: '', PAYMENTS_MODE: 'disabled', GUESS_ELO_FETCH: 'off' };

  execFileSync(process.execPath, ['db/setup.js'], { cwd: root, env, stdio: 'ignore' });
  const server = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: process.env.TEST_VERBOSE ? 'inherit' : 'ignore' });
  t.after(() => server.kill());
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* starting */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }

  const stamp = Date.now();
  const signup = async name => {
    const email = `${name}-${stamp}@example.test`;
    const r = await call('POST', '/api/auth/signup', { body: { name, email, password: `${name}-password` } });
    assert.equal(r.status, 201);
    return { cookie: r.cookie, email, password: `${name}-password` };
  };
  const buyer = await signup('buyer');
  const other = await signup('other');
  const admin = (await call('POST', '/api/auth/signin', { body: { email: adminEmail, password: adminPassword } })).cookie;
  assert.ok(admin);

  const productId = `course_play_${stamp}`;
  const created = await call('POST', '/api/books', { cookie: admin, body: { title: 'Play course', price: 7, status: 'draft' } });
  const bookId = created.data.id;
  await call('POST', `/api/books/${encodeURIComponent(bookId)}/lessons`, { cookie: admin, body: { title: 'Lesson', body: 'Paid words', pgn: '1. e4 e5', content: [{ type: 'text', text: 'Paid words' }] } });
  assert.equal((await call('PATCH', `/api/books/${encodeURIComponent(bookId)}`, { cookie: admin, body: { status: 'published', playProductId: ` ${productId.toUpperCase()} ` } })).status, 200);
  const owns = async cookie => (await call('GET', '/api/books', { cookie })).data.find(b => b.id === bookId)?.owned;

  await t.test('an admin sees what the app charges in Jordan', async () => {
    const priceOf = (cookie, productId) => call('GET', `/api/admin/play-price?productId=${encodeURIComponent(productId)}`, { cookie });
    const boss = (await call('POST', '/api/auth/signin', { body: { email: adminEmail, password: adminPassword } })).cookie;
    assert.equal((await priceOf('', 'course_priced')).status, 401);
    assert.deepEqual((await priceOf(boss, 'course_priced')).data, { known: true, price: 6.16, currency: 'JOD' });
    assert.deepEqual((await priceOf(boss, 'course_none')).data, { known: false, missing: true });
    assert.deepEqual((await priceOf(boss, '../../purchases')).data, { known: false });
  });

  await t.test('the config lists the course and the passes', async () => {
    const { data } = await call('GET', '/api/play/config');
    assert.equal(data.enabled, true);
    assert.deepEqual(data.courses.find(c => c.bookId === bookId), { bookId, productId });
    assert.ok(data.passes.some(p => p.productId === 'premium_d90' || p.tier === 'premium'));
  });

  await t.test('only admins set a product id, and two courses cannot share one', async () => {
    const second = await call('POST', '/api/books', { cookie: admin, body: { title: 'Another', price: 3, status: 'draft' } });
    assert.equal((await call('PATCH', `/api/books/${encodeURIComponent(second.data.id)}`, { cookie: admin, body: { playProductId: productId } })).status, 409);
    assert.equal((await call('PATCH', `/api/books/${encodeURIComponent(second.data.id)}`, { cookie: admin, body: { playProductId: 'pro_d30' } })).status, 400);
  });

  await t.test('a paid book by an instructor is never offered in the app', async () => {
    const writer = await signup('writer');
    const people = (await call('GET', '/api/admin/people?q=writer', { cookie: admin })).data.users;
    const { id } = people.find(person => person.email === writer.email);
    await call('PATCH', `/api/admin/users/${id}`, { cookie: admin, body: { role: 'instructor' } });
    const made = (await call('POST', '/api/books', { cookie: writer.cookie, body: { title: 'By an instructor', price: 9, status: 'draft' } })).data.id;
    await call('POST', `/api/books/${made}/lessons`, { cookie: writer.cookie, body: { title: 'Lesson', content: [{ type: 'text', text: 'Hello' }] } });
    assert.equal((await call('PATCH', `/api/books/${made}`, { cookie: admin, body: { feePaid: true, status: 'published', playProductId: `course_writer_${stamp}` } })).status, 200);
    assert.equal((await call('GET', '/api/play/config')).data.courses.some(c => c.bookId === made), false);
  });

  await t.test('language editions share one product: linking, saving and unlinking keep it in step', async () => {
    const ar = (await call('POST', '/api/books', { cookie: admin, body: { title: 'كورس', price: 7, status: 'draft', language: 'ar' } })).data.id;
    const book = async id => (await call('GET', '/api/books?includeDrafts=1', { cookie: admin })).data.find(b => b.id === id);
    await call('PATCH', `/api/books/${encodeURIComponent(ar)}`, { cookie: admin, body: { language: 'ar', playProductId: `course_ar_${stamp}` } });
    assert.equal((await call('PUT', `/api/books/${encodeURIComponent(ar)}/edition`, { cookie: admin, body: { otherId: bookId } })).status, 200);
    assert.equal((await book(ar)).playProductId, productId, 'linking adopts the English edition product');
    assert.equal((await call('PATCH', `/api/books/${encodeURIComponent(ar)}`, { cookie: admin, body: { playProductId: productId, status: 'published' } })).status, 200, 'an edition may use its course product');
    const { data } = await call('GET', '/api/play/config');
    assert.deepEqual(data.courses.filter(c => [bookId, ar].includes(c.bookId)).map(c => c.productId), [productId, productId]);
    assert.equal((await call('PUT', `/api/books/${encodeURIComponent(ar)}/edition`, { cookie: admin, body: { otherId: null } })).status, 200);
    assert.equal((await book(ar)).playProductId, '', 'an unlinked edition gives the product back');
    assert.equal((await book(bookId)).playProductId, productId);
  });

  await t.test('signed-out and unknown purchases are refused', async () => {
    assert.equal((await call('POST', '/api/play/verify', { body: { productId, purchaseToken: 'whatever-token-1' } })).status, 401);
    assert.equal((await call('POST', '/api/play/verify', { cookie: buyer.cookie, body: { productId, purchaseToken: `never-bought-123-${stamp}` } })).status, 404);
    assert.equal((await call('POST', '/api/play/verify', { cookie: buyer.cookie, body: { productId: 'course_nobody_sells', purchaseToken: `never-bought-123-${stamp}` } })).status, 404);
  });

  await t.test('pending and cancelled payments give nothing', async () => {
    google.add(`pending-token-1-${stamp}`, productId, 2);
    google.add(`cancel-token-1-${stamp}`, productId, 1);
    assert.equal((await call('POST', '/api/play/verify', { cookie: buyer.cookie, body: { productId, purchaseToken: `pending-token-1-${stamp}` } })).status, 409);
    assert.equal((await call('POST', '/api/play/verify', { cookie: buyer.cookie, body: { productId, purchaseToken: `cancel-token-1-${stamp}` } })).status, 409);
    assert.equal(await owns(buyer.cookie), false);
  });

  await t.test('a paid course is granted once, consumed on Google, and stays with the buyer', async () => {
    google.add(`course-token-1-${stamp}`, productId);
    const first = await call('POST', '/api/play/verify', { cookie: buyer.cookie, body: { productId, purchaseToken: `course-token-1-${stamp}`, price: { currency: 'USD', value: '4.99' } } });
    assert.equal(first.status, 201);
    assert.equal(first.data.bookId, bookId);
    assert.equal(await owns(buyer.cookie), true);
    // consumed: the course belongs to this Chess Arena account, and the Google account may buy it again
    assert.equal(google.purchases.get(`course-token-1-${stamp}`).consumptionState, 1);
    const again = await call('POST', '/api/play/verify', { cookie: buyer.cookie, body: { productId, purchaseToken: `course-token-1-${stamp}` } });
    assert.equal(again.status, 200);
    assert.equal(again.data.already, true);
    const stolen = await call('POST', '/api/play/verify', { cookie: other.cookie, body: { productId, purchaseToken: `course-token-1-${stamp}` } });
    assert.equal(stolen.status, 409);
    assert.equal(await owns(other.cookie), false);
  });

  await t.test('a Premium 90-day pass starts Premium at once and is consumed', async () => {
    google.add(`pass-token-1-${stamp}`, 'premium_d90');
    const r = await call('POST', '/api/play/verify', { cookie: buyer.cookie, body: { productId: 'premium_d90', purchaseToken: `pass-token-1-${stamp}`, price: { currency: 'USD', value: '9.99' } } });
    assert.equal(r.status, 201);
    assert.equal(r.data.subscription.tier, 'premium');
    const days = (new Date(r.data.subscription.endsAt) - Date.now()) / 86_400_000;
    assert.ok(days > 89 && days < 91, `about 90 days, got ${days}`);
    assert.equal(google.purchases.get(`pass-token-1-${stamp}`).consumptionState, 1);
    google.add(`pass-token-used-${stamp}`, 'premium_d90');
    google.purchases.get(`pass-token-used-${stamp}`).consumptionState = 1; // already used up elsewhere
    assert.equal((await call('POST', '/api/play/verify', { cookie: buyer.cookie, body: { productId: 'premium_d90', purchaseToken: `pass-token-used-${stamp}` } })).status, 409);
  });

  await t.test('admins see Play purchases; others cannot', async () => {
    assert.equal((await call('GET', '/api/admin/play-purchases', { cookie: buyer.cookie })).status, 403);
    const { data } = await call('GET', '/api/admin/play-purchases', { cookie: admin });
    const course = data.purchases.find(p => p.productId === productId);
    assert.equal(course.settled, true);
    assert.equal(course.amount, 4.99);
    assert.equal(course.currency, 'USD');
  });

  await t.test('a refund reported by Google takes the course and the pass back', async () => {
    google.voided.push({ purchaseToken: `course-token-1-${stamp}` }, { purchaseToken: `pass-token-1-${stamp}` });
    process.env.DATABASE_URL = DB;
    const { playMaintenance } = await import('./routes/playBilling.js');
    const { createPlayClient } = await import('./lib/googlePlay.js');
    const { pool } = await import('../db/pool.js');
    t.after(() => pool.end());
    await playMaintenance(createPlayClient({ env: playEnv }));
    assert.equal(await owns(buyer.cookie), false);
    const me = await call('GET', '/api/bots/me', { cookie: buyer.cookie });
    assert.equal(me.data.subscription, null);
    assert.equal((await call('POST', '/api/play/verify', { cookie: buyer.cookie, body: { productId, purchaseToken: `course-token-1-${stamp}` } })).status, 409);
  });

  await t.test('deleting an account needs the password, removes the person and keeps the records', async () => {
    assert.equal((await call('DELETE', '/api/account', { cookie: admin, body: { confirm: adminPassword } })).status, 403);
    assert.equal((await call('DELETE', '/api/account', { body: { confirm: 'x' } })).status, 401);
    assert.equal((await call('DELETE', '/api/account', { cookie: buyer.cookie, body: { confirm: 'wrong-password' } })).status, 400);
    const done = await call('DELETE', '/api/account', { cookie: buyer.cookie, body: { confirm: buyer.password } });
    assert.equal(done.status, 200);
    assert.match(done.cookie, /^cbp_session=$/);
    assert.equal((await call('GET', '/api/auth/me', { cookie: buyer.cookie })).data?.user ?? null, null);
    assert.equal((await call('POST', '/api/auth/signin', { body: { email: buyer.email, password: buyer.password } })).status >= 400, true);
    const { data } = await call('GET', '/api/admin/play-purchases', { cookie: admin });
    const kept = data.purchases.filter(p => p.productId === productId || p.productId === 'premium_d90');
    assert.ok(kept.length >= 2, 'purchase records stay');
    assert.ok(kept.every(p => p.userEmail === null), 'without the person');
  });

  await t.test('another account on the same phone (same Google account) buys the course with its own purchase', async () => {
    const second = await signup('second-account');
    assert.equal(await owns(second.cookie), false);
    google.add(`course-token-2-${stamp}`, productId);
    const bought = await call('POST', '/api/play/verify', { cookie: second.cookie, body: { productId, purchaseToken: `course-token-2-${stamp}` } });
    assert.equal(bought.status, 201, JSON.stringify(bought.data));
    assert.equal(await owns(second.cookie), true);
    assert.equal(google.purchases.get(`course-token-2-${stamp}`).consumptionState, 1);
  });
});
