/**
 * Instructors selling their paid books on WhatsApp: the fee, their codes and what the store may not sell.
 * Runs against a real server and a THROWAWAY database, like server/integration.test.js.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { createOrder } from './lib/orders.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DB = process.env.TEST_DATABASE_URL;
const port = 3400 + Math.floor(Math.random() * 250); // fetch refuses 3659
const base = `http://127.0.0.1:${port}`;
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const adminEmail = 'integration-admin@example.test';
const adminPassword = 'integration-password-123';
const env = { ...process.env, DATABASE_URL: DB, API_PORT: String(port), API_HOST: '127.0.0.1', ADMIN_EMAIL: adminEmail, ADMIN_PASSWORD: adminPassword, SMTP_URL: '', PAYMENTS_MODE: 'disabled', GUESS_ELO_FETCH: 'off', PUZZLE_STARTER: 'off' };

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

/** The first 3 lessons of a book are its free trial: fills them, so the lessons a test adds next are paid. */
async function fillTrial(bookId, cookie, count = 3) {
  for (let i = 1; i <= count; i++) {
    const made = await call('POST', `/api/books/${encodeURIComponent(bookId)}/lessons`, { cookie, body: { title: `Trial ${i}`, content: [{ type: 'text', text: 'Hello' }] } });
    assert.equal(made.status, 201);
  }
}

/** Rows no route makes any more: an old cart line and a sale from before. */
async function inDatabase(work) {
  const client = new pg.Client({ connectionString: DB });
  await client.connect();
  try { return await work(client); } finally { await client.end(); }
}

test('instructors sell their own books', { skip: !DB && 'set TEST_DATABASE_URL to a throwaway database' }, async t => {
  execFileSync(process.execPath, ['db/setup.js'], { cwd: root, env, stdio: 'ignore' });
  const server = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: process.env.TEST_VERBOSE ? 'inherit' : 'ignore' });
  t.after(() => server.kill());
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* starting */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }

  const admin = (await call('POST', '/api/auth/signin', { body: { email: adminEmail, password: adminPassword } })).cookie;
  assert.ok(admin, 'admin signs in');
  // the store's own paid book
  const id = (await call('POST', '/api/books', { cookie: admin, body: { title: 'Store book', price: 9.99, status: 'draft' } })).data.id;
  await fillTrial(id, admin);
  assert.equal((await call('PATCH', `/api/books/${encodeURIComponent(id)}`, { cookie: admin, body: { status: 'published' } })).status, 200);

  await t.test('instructors sell their own paid books on WhatsApp, with their own codes', async () => {
    const stamp = Date.now(), at = bookId => `/api/books/${encodeURIComponent(bookId)}`;
    const join = async (name, role) => {
      const made = await call('POST', '/api/auth/signup', { body: { name, email: `${name}-${stamp}@example.test`, password: 'some-password-1' } });
      assert.equal(made.status, 201);
      if (role) assert.equal((await call('PATCH', `/api/admin/users/${made.data.user.id}`, { cookie: admin, body: { role } })).status, 200);
      return { cookie: made.cookie, id: made.data.user.id };
    };
    const [sami, rana, buyer, buyer2, buyer3] = [await join('sami', 'instructor'), await join('rana', 'instructor'), await join('buyer'), await join('buyer2'), await join('buyer3')];
    const write = async (cookie, body) => {
      const made = await call('POST', '/api/books', { cookie, body: { language: 'en', ...body } });
      assert.equal(made.status, 201);
      await fillTrial(made.data.id, cookie, 4);
      return made.data.id;
    };
    const seen = async (bookId, cookie = '', drafts = '') => (await call('GET', `/api/books${drafts}`, { cookie })).data.find(b => b.id === bookId);
    const mine = await write(sami.cookie, { title: 'Sami on the Vienna', price: 20 });
    const hers = await write(rana.cookie, { title: 'Rana on endgames', price: 10 });

    // the number, then the review
    const early = await call('PATCH', at(mine), { cookie: sami.cookie, body: { review: true } });
    assert.equal(early.status, 409);
    assert.match(early.data.error, /WhatsApp number/);
    assert.equal((await call('PUT', '/api/instructor/sales', { cookie: sami.cookie, body: { whatsapp: '0791234567' } })).status, 400, 'a number without the country code');
    assert.equal((await call('PUT', '/api/instructor/sales', { cookie: sami.cookie, body: { whatsapp: '+962 79 123 4567' } })).data.whatsapp, '962791234567');
    assert.equal((await call('PUT', '/api/instructor/sales', { cookie: buyer.cookie, body: { whatsapp: '962791234567' } })).status, 403);
    assert.equal((await call('PATCH', at(mine), { cookie: sami.cookie, body: { review: true } })).status, 200);

    // the fee: only an admin marks it, and nothing is published without it
    assert.equal((await call('PATCH', at(mine), { cookie: sami.cookie, body: { feePaid: true } })).status, 403);
    const unpaid = await call('PATCH', at(mine), { cookie: admin, body: { status: 'published' } });
    assert.equal(unpaid.status, 409);
    assert.match(unpaid.data.error, /\$10/);
    assert.equal((await call('PATCH', at(mine), { cookie: admin, body: { feePaid: true } })).status, 200);
    assert.equal((await seen(mine, sami.cookie, '?includeDrafts=1')).feePaid, true);
    assert.equal((await call('PATCH', at(mine), { cookie: admin, body: { status: 'published' } })).status, 200);
    assert.equal((await call('PATCH', at(mine), { cookie: sami.cookie, body: { title: 'Past the review' } })).status, 409, 'a live book changes through its private copy (teach.integration.test.js)');
    assert.equal((await call('PATCH', at(mine), { cookie: admin, body: { title: 'Sami on the Vienna Game', price: 20 } })).status, 200);

    // a free book needs no fee, until it gets a price
    const free = await write(sami.cookie, { title: 'Sami for free', price: 0 });
    assert.equal((await call('PATCH', at(free), { cookie: admin, body: { status: 'published' } })).status, 200);
    assert.equal((await call('PATCH', at(free), { cookie: sami.cookie, body: { price: 5 } })).status, 409);
    assert.equal((await seen(free)).price, 0);

    // a translation shares the fee while it is part of the book, and cannot leave with it
    const arabic = await write(sami.cookie, { title: 'سامي', price: 20, language: 'ar' });
    assert.equal((await call('PUT', `${at(mine)}/edition`, { cookie: admin, body: { otherId: arabic } })).status, 200);
    assert.equal((await call('PATCH', at(mine), { cookie: admin, body: { status: 'published' } })).status, 200);
    assert.equal((await seen(arabic)).status, 'published');
    assert.equal((await call('PUT', `${at(arabic)}/edition`, { cookie: admin, body: { otherId: null } })).status, 200);
    assert.equal(await seen(arabic), undefined, 'back to a draft');
    assert.ok(await seen(mine), 'the book with the fee stays');
    // linking the store's own live book to an instructor's would do the same
    assert.equal((await call('PUT', `${at(id)}/edition`, { cookie: admin, body: { otherId: arabic } })).status, 409);

    // what the public sees: no phone number, no fee
    const shown = await seen(mine);
    assert.equal(shown.byInstructor, true);
    assert.equal(shown.sellerReady, true);
    assert.equal('feePaid' in shown, false);
    assert.equal(JSON.stringify(shown).includes('962791234567'), false);
    assert.equal((await seen(id)).byInstructor, undefined, 'the store’s own book is as before');

    // no store checkout
    const cart = await call('POST', '/api/cart', { cookie: buyer.cookie, body: { clientId: 'client-buyer-1', bookId: mine } });
    assert.equal(cart.status, 409);
    assert.equal(cart.data.reason, 'instructor');
    await inDatabase(db => db.query("INSERT INTO cart_items(user_id,client_key,book_id) VALUES($1,$2,$3)", [buyer.id, `user:${buyer.id}`, mine]));
    assert.equal((await call('POST', '/api/orders', { cookie: buyer.cookie, body: { clientId: 'client-buyer-1', whatsapp: true } })).status, 400, 'an old cart line is not sold either');
    assert.deepEqual((await call('GET', '/api/cart?clientId=client-buyer-1', { cookie: buyer.cookie })).data, []);
    assert.equal((await call('POST', `${at(mine)}/enroll?clientId=client-buyer-1`, { cookie: buyer.cookie })).status >= 400, true);

    // Buy opens the instructor's chat
    const chat = await call('POST', `${at(mine)}/whatsapp`, { body: { language: 'en' } });
    assert.equal(chat.status, 200);
    const text = decodeURIComponent(chat.data.url);
    assert.ok(chat.data.url.startsWith('https://wa.me/962791234567?text='));
    assert.match(text, /Sami on the Vienna Game/);
    assert.match(text, /20/);
    assert.ok(text.includes(`/courses/${mine}`));
    assert.equal((await call('POST', `${at(id)}/whatsapp`, { body: {} })).status, 404, 'the store’s book has no such chat');

    // codes only for their own books
    const code = (cookie, body) => call('POST', '/api/instructor/promos', { cookie, body });
    assert.equal((await code(sami.cookie, { code: `HERS${stamp}`, type: 'percent', value: 50, bookId: hers })).status, 403);
    assert.equal((await code(sami.cookie, { code: `STORE${stamp}`, type: 'percent', value: 100, bookId: id })).status, 403);
    assert.equal((await code(sami.cookie, { code: `ALL${stamp}`, type: 'percent', value: 100 })).status, 400, 'a code always names a book');
    assert.equal((await code(buyer.cookie, { paidStudent: true, bookId: mine })).status, 403);
    const half = await code(sami.cookie, { code: `HALF${stamp}`, type: 'percent', value: 50, maxUses: 1, bookId: mine, appliesTo: 'all' });
    assert.equal(half.status, 201);
    assert.equal(half.data.appliesTo, 'courses');
    assert.equal((await call('PATCH', `/api/instructor/promos/${half.data.id}`, { cookie: sami.cookie, body: { ...half.data, bookId: hers } })).status, 403, 'nor moved to another book');
    assert.equal((await call('PATCH', `/api/instructor/promos/${half.data.id}`, { cookie: rana.cookie, body: { ...half.data, bookId: hers } })).status, 404);
    assert.equal((await call('DELETE', `/api/instructor/promos/${half.data.id}`, { cookie: rana.cookie })).status, 404);
    assert.equal((await call('GET', '/api/instructor/promos', { cookie: rana.cookie })).data.length, 0);

    // below 100%: the new price, in the message too; asking to buy uses nothing up
    const use = (cookie, typed, action = 'code', bookId = mine) => call('POST', `${at(bookId)}/${action}`, { cookie, body: { code: typed } });
    assert.equal((await use('', half.data.code)).status, 401);
    assert.equal((await use(buyer.cookie, half.data.code)).data.total, 10);
    assert.equal((await use(buyer.cookie, half.data.code, 'redeem')).status, 409, 'it does not give the book');
    assert.equal((await use(buyer.cookie, half.data.code, 'code', hers)).status, 404, 'a draft sells nothing');
    for (let i = 0; i < 2; i++) {
      const withCode = await use(buyer.cookie, half.data.code, 'whatsapp');
      assert.equal(withCode.status, 200, 'the same student may open the chat again');
      assert.match(decodeURIComponent(withCode.data.url), new RegExp(`Code: ${half.data.code}[\\s\\S]*10`));
    }
    const uses = async promo => (await call('GET', '/api/instructor/promos', { cookie: sami.cookie })).data.find(p => p.id === promo.id).usedCount;
    const sales = async (who = sami) => (await call('GET', '/api/instructor/sales', { cookie: who.cookie })).data;
    assert.equal(await uses(half.data), 0, 'pressing Buy counts nothing');
    assert.equal((await use(buyer2.cookie, half.data.code, 'whatsapp')).status, 200, 'and leaves the code to others');

    // both are on the instructor's list, once each, by name only
    let list = await sales();
    assert.deepEqual(list.waiting.map(r => [r.student, r.price, r.code]).sort(), [['buyer', 10, half.data.code], ['buyer2', 10, half.data.code]]);
    assert.equal(JSON.stringify(list).includes('@example.test'), false, 'no email address');
    assert.deepEqual([list.sold.length, list.storeSales], [0, false]);
    assert.deepEqual((await sales(rana)).waiting, [], 'nobody else sees them');
    const [askBuyer, askBuyer2] = ['buyer', 'buyer2'].map(name => list.waiting.find(r => r.student === name));

    // only the instructor gives the book, and only once
    const giveTo = (who, row) => call('POST', `/api/instructor/sales/${row.id}/give`, { cookie: who.cookie, body: {} });
    assert.equal((await giveTo(rana, askBuyer)).status, 404);
    assert.equal((await giveTo(buyer, askBuyer)).status, 403);
    assert.equal((await giveTo(sami, { id: 'x' })).status, 404);
    assert.equal((await seen(mine, buyer.cookie)).owned, false);
    const twice = await Promise.all([giveTo(sami, askBuyer), giveTo(sami, askBuyer)]);
    assert.deepEqual(twice.map(r => r.status).sort(), [200, 404]);
    assert.equal((await seen(mine, buyer.cookie)).owned, true);
    assert.equal(await uses(half.data), 1, 'the discount is counted with the sale');
    list = await sales();
    assert.deepEqual(list.sold.map(r => [r.student, r.price, r.code]), [['buyer', 10, half.data.code]]);
    assert.deepEqual(list.totals, [{ currency: list.sold[0].currency, copies: 1, total: 10 }]);
    assert.equal(list.waiting[0].codeProblem?.length > 0, true, 'the other student’s code has ended meanwhile');
    assert.equal((await use(buyer.cookie, undefined, 'whatsapp')).status, 409, 'an owner has nothing to buy');
    assert.equal((await use(buyer2.cookie, half.data.code)).status, 409, 'used up');

    // off the list, without the book; asking again puts them back at the full price
    assert.equal((await call('DELETE', `/api/instructor/sales/${askBuyer2.id}`, { cookie: rana.cookie })).status, 404);
    assert.equal((await call('DELETE', `/api/instructor/sales/${askBuyer2.id}`, { cookie: sami.cookie })).data.waiting.length, 0);
    assert.equal((await seen(mine, buyer2.cookie)).owned, false);
    assert.equal((await use(buyer2.cookie, undefined, 'whatsapp')).data.listed, true);
    assert.deepEqual((await sales()).waiting.map(r => [r.student, r.price]), [['buyer2', 20]]);

    // a store code for every course takes nothing off an instructor's price
    const store = await call('POST', '/api/admin/promos', { cookie: admin, body: { code: `SHOP${stamp}`, type: 'percent', value: 100 } });
    assert.equal(store.status, 201);
    assert.equal((await use(buyer.cookie, store.data.code, 'redeem')).status, 409);
    // and an instructor's code does nothing in the store's cart
    assert.equal((await call('POST', '/api/cart', { cookie: buyer.cookie, body: { clientId: 'client-buyer-1', bookId: id } })).status, 200);
    const fresh = await code(sami.cookie, { code: `FRESH${stamp}`, type: 'percent', value: 100, bookId: mine });
    const inCart = await call('POST', '/api/promo/check', { cookie: buyer.cookie, body: { clientId: 'client-buyer-1', code: fresh.data.code } });
    assert.equal(inCart.status, 409);
    assert.match(inCart.data.error, /from an instructor/);

    // a paid student: a random code, 100%, once, even when two people try it together
    const gift = await code(sami.cookie, { paidStudent: true, bookId: mine });
    assert.equal(gift.status, 201);
    assert.deepEqual([gift.data.value, gift.data.maxUses, gift.data.type], [100, 1, 'percent']);
    assert.match(gift.data.code, /^BOOK-[A-Z2-9]{10}$/);
    const race = await Promise.all([use(buyer2.cookie, gift.data.code, 'redeem'), use(buyer3.cookie, gift.data.code, 'redeem')]);
    assert.deepEqual(race.map(r => r.status).sort(), [201, 409]);
    const winner = race[0].status === 201 ? buyer2 : buyer3;
    const got = await seen(mine, winner.cookie);
    assert.equal(got.owned, true);
    assert.ok(got.lessons.at(-1).content.length, 'the paid lessons are open');
    assert.equal((await use(winner.cookie, gift.data.code, 'redeem')).status, 409);
    // the code of a paid student is a sale at the book's price, a general 100% code a free copy
    const newest = (await sales()).sold[0];
    assert.deepEqual([newest.student, newest.price, newest.code], [winner === buyer2 ? 'buyer2' : 'buyer3', 20, gift.data.code]);
    const guest = await join('guest');
    assert.equal((await use(guest.cookie, undefined, 'whatsapp')).status, 200);
    assert.equal((await use(guest.cookie, fresh.data.code, 'redeem')).status, 201);
    list = await sales();
    assert.deepEqual([list.sold[0].student, list.sold[0].price], ['guest', 0]);
    assert.equal(list.waiting.some(r => r.student === 'guest'), false, 'no longer waiting');

    // Premium opens the store's books, never an instructor's: paid or free, in any part of the site
    const vip = await join('vip');
    await inDatabase(async db => {
      await db.query("INSERT INTO bot_subscriptions(user_id,reference,days,amount,currency,status,tier,starts_at,ends_at) VALUES($1,$2,30,10,'JOD','active','premium',NOW(),NOW()+INTERVAL '30 days')", [vip.id, `VIP-${stamp}`]);
      const puzzle = { id: 'p1', type: 'exercise', title: '', explanation: 'Solve it', exercise: { version: 1, startingFen: START, userColor: 'w', root: { id: 'root', children: [{ id: 'm1', san: 'e4', accepted: true, children: [] }] } } };
      for (const bookId of [mine, id]) {
        const { rows: [last] } = await db.query('SELECT l.id FROM lessons l JOIN chapters c ON c.id=l.chapter_id WHERE c.book_id=$1 ORDER BY c.position DESC,l.position DESC LIMIT 1', [bookId]);
        await db.query("UPDATE lesson_pages SET blocks=blocks||$2::jsonb WHERE lesson_id=$1 AND position=0", [last.id, JSON.stringify([puzzle])]);
        await db.query("UPDATE lessons SET content=content||$2::jsonb WHERE id=$1", [last.id, JSON.stringify([puzzle])]);
      }
      await db.query("UPDATE books SET practice='{\"enabled\":true}' WHERE id=ANY($1)", [[mine, id]]);
    });
    const lastLesson = book => book.lessons.at(-1);
    const [vipStore, vipMine, vipFree] = [await seen(id, vip.cookie), await seen(mine, vip.cookie), await seen(free, vip.cookie)];
    assert.deepEqual([vipStore.owned, vipStore.includedWithPremium], [true, true]);
    assert.deepEqual([vipMine.owned, vipMine.includedWithPremium, vipFree.owned], [false, false, false]);
    assert.equal(lastLesson(vipMine).content?.length || 0, 0, 'the paid lesson stays closed');
    const tries = async bookId => {
      const lesson = lastLesson(await seen(bookId, admin)), index = (await seen(bookId, admin)).lessons.length - 1;
      return [
        (await call('POST', '/api/notes', { cookie: vip.cookie, body: { bookId, lessonId: lesson.id, stepIndex: 0, body: 'mine' } })).status,
        (await call('PUT', `/api/progress/${encodeURIComponent(bookId)}`, { cookie: vip.cookie, body: { lessonIndex: index, lessonId: lesson.id, pageIndex: 0, completed: true } })).status,
        (await call('PUT', `${at(bookId)}/reviews`, { cookie: vip.cookie, body: { rating: 5, body: 'A very good book for me.' } })).status,
        (await call('GET', `${at(bookId)}/practice/moves?fen=${encodeURIComponent(START)}`, { cookie: vip.cookie })).status,
        Object.keys((await call('POST', `${at(bookId)}/road`, { cookie: vip.cookie, body: { results: { p1: { s: 3, a: false } } } })).data.results).length,
      ];
    };
    // a note, progress, a review, the practice computer, a puzzle
    assert.deepEqual(await tries(mine), [403, 403, 403, 403, 0]);
    assert.deepEqual(await tries(id), [201, 200, 200, 200, 1]);
    const vipCart = await call('POST', '/api/cart', { cookie: vip.cookie, body: { clientId: 'client-vip-1', bookId: mine } });
    assert.equal(vipCart.data.reason, 'instructor', 'not "included in your Premium plan"');
    assert.equal((await call('POST', '/api/cart', { cookie: vip.cookie, body: { clientId: 'client-vip-1', bookId: id } })).data.reason, 'premium');
    // they buy it like everyone else; two codes sent together use up only one
    const pair = [(await code(sami.cookie, { paidStudent: true, bookId: mine })).data.code, (await code(sami.cookie, { paidStudent: true, bookId: mine })).data.code];
    const both = await Promise.all(pair.map(typed => use(vip.cookie, typed, 'redeem')));
    assert.deepEqual(both.map(r => r.status).sort(), [201, 409]);
    assert.equal((await call('GET', '/api/instructor/promos', { cookie: sami.cookie })).data.filter(p => pair.includes(p.code)).reduce((n, p) => n + p.usedCount, 0), 1);
    const vipOwns = await seen(mine, vip.cookie);
    assert.deepEqual([vipOwns.owned, vipOwns.includedWithPremium], [true, false]);

    // an admin sends a book back with a note; the instructor reads it, others do not, and a new review clears it
    const note = async (cookie, body, bookId = hers) => call('PATCH', at(bookId), { cookie, body });
    assert.equal((await note(rana.cookie, { review: false, reviewNote: 'mine' })).status, 403);
    assert.equal((await note(admin, { review: false, reviewNote: ' ' })).status, 400);
    assert.equal((await note(admin, { review: false, reviewNote: 'no' }, mine)).status, 409, 'a live book is not sent back');
    assert.equal((await note(admin, { review: false, reviewNote: 'Fix lesson 2 <b>' })).status, 200);
    assert.equal((await seen(hers, rana.cookie, '?includeDrafts=1')).reviewNote, 'Fix lesson 2 <b>');
    assert.equal('reviewNote' in (await seen(mine)), false);
    await call('PUT', '/api/instructor/sales', { cookie: rana.cookie, body: { whatsapp: '+962791234568' } });
    assert.equal((await note(rana.cookie, { review: true })).status, 200);
    assert.equal((await seen(hers, rana.cookie, '?includeDrafts=1')).reviewNote, '');

    // admins see how many books each instructor sold
    assert.equal((await call('GET', '/api/admin/instructors', { cookie: admin })).data.find(p => p.id === sami.id).sold, (await sales()).sold.length);

    // the fees, for admins only
    assert.equal((await call('GET', '/api/admin/instructors/fees', { cookie: sami.cookie })).status, 403);
    const { data: fees } = await call('GET', '/api/admin/instructors/fees', { cookie: admin });
    const feeOf = title => fees.find(fee => fee.title === title);
    assert.ok(feeOf('Sami on the Vienna Game').paidAt);
    assert.equal(feeOf('Rana on endgames').paidAt, null);
    assert.equal(feeOf('Rana on endgames').instructor, 'rana');

    // no share for the store sale that never was; older earnings are still there
    const { data: earnings } = await call('GET', '/api/instructor/earnings', { cookie: sami.cookie });
    assert.deepEqual(earnings.totals, []);
    await inDatabase(async db => {
      await db.query('BEGIN');
      const order = await createOrder(db, { user: { id: buyer.id, email: 'x@example.test' }, clientKey: `user:${buyer.id}`, items: [{ id: mine, title: 'Sami', price: 20 }], price: { subtotal: 20, discount: 0, total: 20 }, currency: { code: 'JOD' } });
      await db.query("UPDATE orders SET status='paid' WHERE id=$1", [order.id]);
      await db.query('COMMIT');
    });
    assert.equal((await call('GET', '/api/instructor/earnings', { cookie: sami.cookie })).data.totals[0].earned, 14);
  });
});
