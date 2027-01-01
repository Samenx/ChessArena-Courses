/**
 * What people try that they should not: a code twice, two clicks at once, buying what is not for sale.
 * A real server and a THROWAWAY database; skipped unless TEST_DATABASE_URL is set.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DB = process.env.TEST_DATABASE_URL;
const port = 3900 + Math.floor(Math.random() * 90);
const base = `http://127.0.0.1:${port}`;
const ADMIN = { email: 'integration-admin@example.test', password: 'integration-password-123' };
const env = { ...process.env, NODE_ENV: 'test', APP_URL: '', DATABASE_URL: DB, API_PORT: String(port), API_HOST: '127.0.0.1', ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password, SMTP_URL: '', PAYMENTS_MODE: 'disabled', GUESS_ELO_FETCH: 'off', PUZZLE_STARTER: 'off' };

async function call(method, url, { cookie = '', body } = {}) {
  const response = await fetch(base + url, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, data: await response.json().catch(() => null), cookie: (response.headers.get('set-cookie') || '').split(';')[0] };
}

test('things people should not get away with', { skip: !DB && 'set TEST_DATABASE_URL to a throwaway database' }, async t => {
  execFileSync(process.execPath, ['db/setup.js'], { cwd: root, env, stdio: 'ignore' });
  const server = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: process.env.TEST_VERBOSE ? 'inherit' : 'ignore' });
  const db = new pg.Pool({ connectionString: DB });
  t.after(async () => { server.kill(); await db.end(); });
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(`${base}/api/live`)).ok) break; } catch { /* starting */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  const stamp = Date.now(), clientId = `abuse-${stamp}`;
  const signup = async name => {
    const email = `${name}-${stamp}@example.test`;
    const r = await call('POST', '/api/auth/signup', { body: { name, email, password: `${name}-password` } });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    return { cookie: r.cookie, email, password: `${name}-password`, id: r.data.user.id };
  };
  const admin = (await call('POST', '/api/auth/signin', { body: ADMIN })).cookie;
  const course = async (title, price, extra = {}) => {
    const { id } = (await call('POST', '/api/books', { cookie: admin, body: { title: `${title} ${stamp}`, price, status: 'draft', ...extra } })).data;
    await call('POST', `/api/books/${id}/lessons`, { cookie: admin, body: { title: 'Lesson', content: [{ type: 'text', text: 'Hi' }] } });
    assert.equal((await call('PATCH', `/api/books/${id}`, { cookie: admin, body: { status: 'published' } })).status, 200);
    return id;
  };
  const code = async (name, over = {}) => {
    const r = await call('POST', '/api/admin/promos', { cookie: admin, body: { code: `${name}${stamp}`, type: 'percent', value: 100, active: true, appliesTo: 'courses', ...over } });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    return `${name}${stamp}`;
  };
  const add = (who, bookId) => call('POST', '/api/cart', { cookie: who.cookie, body: { clientId, bookId } });
  const cart = async who => (await call('GET', `/api/cart?clientId=${clientId}`, { cookie: who.cookie })).data;
  const order = (who, promoCode, over = {}) => call('POST', '/api/orders', { cookie: who.cookie, body: { clientId, promoCode, ...over } });
  const owned = async who => (await call('GET', '/api/books', { cookie: who.cookie })).data.filter(b => b.owned).map(b => b.id);
  const usedCount = async name => (await db.query('SELECT used_count AS n FROM promo_codes WHERE code=$1', [name])).rows[0].n;

  const [one, two, three] = [await course('One', 10), await course('Two', 20), await course('Three', 30)];
  const ann = await signup('ann'), ben = await signup('ben'), cleo = await signup('cleo');

  await t.test('a code for everything, clicked five times at once, gives one order', async () => {
    const free = await code('FIVE');
    await add(ann, one);
    const answers = await Promise.all(Array.from({ length: 5 }, () => order(ann, free)));
    assert.equal(answers.filter(r => r.status === 201).length, 1);
    assert.equal(await usedCount(free), 1);
    assert.equal((await call('GET', '/api/orders', { cookie: ann.cookie })).data.length, 1);
    await add(ann, two);
    assert.equal((await order(ann, free)).status, 409, 'the same code again');
    assert.equal((await order(ann, free.toLowerCase())).status, 409, 'in small letters');
    assert.deepEqual(await owned(ann), [one]);
  });

  await t.test('two people race for the last use of a code', async () => {
    const last = await code('LAST', { maxUses: 1 });
    await add(ben, one); await add(cleo, one);
    const answers = await Promise.all([order(ben, last), order(cleo, last)]);
    assert.deepEqual(answers.map(r => r.status).sort(), [201, 409]);
    assert.equal(await usedCount(last), 1);
  });

  await t.test('expired, switched off, unknown, other-course and impossible codes give nothing', async () => {
    const late = await code('LATE', { expiresAt: new Date(Date.now() + 86_400_000).toISOString() }), other = await code('OTHER', { bookId: three });
    await db.query("UPDATE promo_codes SET expires_at=NOW()-INTERVAL '1 minute' WHERE code=$1", [late]);
    for (const bad of [late, other, `NOPE${stamp}`, "' OR 1=1 --", { $ne: 1 }]) assert.ok([400, 404, 409].includes((await order(ann, bad)).status), JSON.stringify(bad));
    for (const value of [-10, 0, 101, 'abc', null]) assert.equal((await call('POST', '/api/admin/promos', { cookie: admin, body: { code: `BAD${stamp}`, type: 'percent', value } })).status, 400, String(value));
    assert.equal((await call('POST', '/api/admin/promos', { cookie: ann.cookie, body: { code: 'MINE', type: 'percent', value: 100 } })).status, 403);
    assert.deepEqual(await owned(ann), [one]);
  });

  await t.test('CliQ: one code on two waiting orders is honoured once, and a refund takes the course back', async () => {
    assert.equal((await call('PUT', '/api/admin/payments/settings', { cookie: admin, body: { whatsapp: '+962 79 123 4567' } })).status, 200);
    const half = await code('HALF', { value: 50 }), dan = await signup('dan');
    const ids = [];
    for (const book of [one, two]) {
      await add(dan, book);
      const r = await order(dan, half, { whatsapp: true });
      assert.equal(r.status, 201, JSON.stringify(r.data));
      ids.push((await db.query('SELECT id FROM orders WHERE reference=$1', [r.data.reference])).rows[0].id);
    }
    const act = (id, action) => call('POST', `/api/admin/payments/${id}/${action}`, { cookie: admin });
    assert.equal((await act(ids[0], 'refund')).status, 409, 'not paid yet');
    const both = await Promise.all(ids.map(id => act(id, 'approve')));
    assert.deepEqual(both.map(r => r.status).sort(), [200, 409]);
    assert.match(both.find(r => r.status === 409).data.error, /already used this promo code/);
    assert.equal(await usedCount(half), 1);
    const [won, lost] = both[0].status === 200 ? ids : [...ids].reverse();
    assert.equal((await owned(dan)).length, 1);
    assert.equal((await db.query('SELECT status FROM orders WHERE id=$1', [lost])).rows[0].status, 'pending_payment', 'still waiting, so it can be rejected');
    assert.equal((await act(won, 'approve')).status, 409, 'approved twice');
    assert.equal((await call('POST', `/api/admin/payments/${won}/refund`, { cookie: dan.cookie })).status, 403);
    assert.equal((await act(won, 'refund')).status, 200);
    assert.equal((await act(won, 'refund')).status, 409);
    assert.deepEqual(await owned(dan), []);
  });

  await t.test('the cart holds only what can be bought, and a course once whatever the language', async () => {
    await add(cleo, two); await add(cleo, three);
    await call('PATCH', `/api/books/${two}`, { cookie: admin, body: { status: 'draft' } });
    const all = await code('ALL');
    assert.deepEqual(await cart(cleo), [three].concat((await owned(cleo)).includes(one) ? [] : [one]).sort((a, b) => (a === one ? -1 : b === one ? 1 : 0)));
    assert.equal((await add(cleo, two)).status, 409);
    assert.equal((await order(cleo, all)).status, 201);
    assert.equal((await owned(cleo)).includes(two), false, 'taken off sale while it was in the cart');
    await call('PATCH', `/api/books/${two}`, { cookie: admin, body: { status: 'published' } });
    const arabic = await course('Arabic three', 30, { language: 'ar' });
    await db.query('UPDATE books SET edition_group=$2 WHERE id=ANY($1)', [[three, arabic], '11111111-1111-4111-8111-111111111111']);
    assert.equal((await add(cleo, arabic)).status, 409, 'owned in the other language');
    await add(ben, three); await add(ben, arabic);
    const left = await cart(ben);
    assert.equal(left.includes(three), false);
    assert.equal(left.includes(arabic), true);
  });

  await t.test('a free plan starts although a CliQ request is waiting, and its code works once', async () => {
    const plan = { tier: 'pro', planId: (await call('GET', '/api/bot-settings')).data.plans[0].id };
    assert.equal((await call('POST', '/api/bot-subscription', { cookie: ben.cookie, body: { ...plan, whatsapp: true } })).status, 201);
    const gift = await code('GIFT', { appliesTo: 'subscriptions' });
    const answers = await Promise.all([1, 2, 3].map(() => call('POST', '/api/bot-subscription', { cookie: ben.cookie, body: { ...plan, promoCode: gift } })));
    assert.deepEqual(answers.map(r => r.status).sort(), [201, 409, 409], JSON.stringify(answers.map(r => r.data)));
    assert.equal(await usedCount(gift), 1);
  });

  await t.test('instructors do not rate their own book', async () => {
    const eve = await signup('eve');
    const free = await course('Free by Eve', 0);
    await db.query('UPDATE books SET created_by=$2 WHERE id=$1', [free, eve.id]);
    await db.query("UPDATE users SET role='instructor' WHERE id=$1", [eve.id]);
    await call('POST', `/api/books/${free}/enroll`, { cookie: eve.cookie });
    const rate = who => call('PUT', `/api/books/${free}/reviews`, { cookie: who.cookie, body: { rating: 5, body: 'Great' } });
    assert.equal((await rate(eve)).status, 403);
    assert.equal((await call('GET', `/api/books/${free}/reviews`, { cookie: eve.cookie })).data.canReview, false);
    assert.equal((await rate(ben)).status, 403, 'without the course');
    await call('POST', `/api/books/${free}/enroll`, { cookie: ben.cookie });
    assert.equal((await rate(ben)).status, 200);
    for (const rating of [0, 6, 4.5, '5; DROP TABLE books']) assert.equal((await call('PUT', `/api/books/${free}/reviews`, { cookie: ben.cookie, body: { rating } })).status, 400);
    assert.equal((await call('PATCH', `/api/books/${free}`, { cookie: admin, body: { author: 'x'.repeat(500) } })).status, 400);
    assert.equal((await call('PATCH', `/api/books/${free}`, { cookie: admin, body: { coverImage: { a: 1 } } })).status, 400);
  });

  await t.test('a new password signs out every other device', async () => {
    const phone = (await call('POST', '/api/auth/signin', { body: { email: ann.email, password: ann.password } })).cookie;
    const changed = await call('POST', '/api/auth/password', { cookie: ann.cookie, body: { current: ann.password, next: 'a-new-password' } });
    assert.equal(changed.status, 200);
    const me = async cookie => (await call('GET', '/api/auth/me', { cookie })).data?.user?.email;
    assert.equal(await me(phone), undefined);
    assert.equal(await me(ann.cookie), undefined);
    assert.equal(await me(changed.cookie), ann.email, 'the device that changed it stays signed in');
  });

  await t.test('guessing one password is stopped, while a class can still sign up from one room', async () => {
    const tries = [];
    for (let i = 0; i < 12; i++) tries.push((await call('POST', '/api/auth/signin', { body: { email: cleo.email, password: `guess-${i}` } })).status);
    assert.equal(tries[0], 401);
    assert.equal(tries.at(-1), 429);
    assert.equal((await call('POST', '/api/auth/signin', { body: { email: ben.email, password: ben.password } })).status, 200, 'someone else in the same room');
    for (let i = 0; i < 12; i++) await signup(`class${i}`);
  });

  await t.test('sales cannot be made up, and the last admin cannot shut themselves out', async () => {
    for (const name of ['purchase', 'signup_complete', 'badge_earned', 'enroll', 'nonsense']) assert.equal((await call('POST', '/api/events', { body: { name, clientId } })).status, 400, name);
    assert.equal((await call('POST', '/api/events', { body: { name: 'visit', clientId } })).status, 202);
    const { id } = (await call('GET', '/api/auth/me', { cookie: admin })).data.user;
    assert.equal((await call('PATCH', `/api/admin/users/${id}`, { cookie: admin, body: { role: 'student' } })).status, 409);
    assert.equal((await call('PATCH', `/api/admin/users/${ben.id}`, { cookie: ben.cookie, body: { role: 'admin' } })).status, 403);
  });

  await t.test('the short course list holds the same courses and hides the same lessons', async () => {
    const [full, short] = await Promise.all(['', '&compact=1'].map(async q => (await call('GET', `/api/books?clientId=${clientId}${q}`)).data));
    assert.deepEqual(short.map(b => b.id), full.map(b => b.id));
    assert.equal('lessons' in short[0], false);
    await call('PATCH', `/api/books/${one}`, { cookie: admin, body: { price: 11 } });
    assert.equal((await call('GET', `/api/books?clientId=${clientId}&compact=1`)).data.find(b => b.id === one).price, 11, 'a new price shows at once');
  });
});
