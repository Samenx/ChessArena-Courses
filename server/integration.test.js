/**
 * Route-level access tests against a real server and a THROWAWAY database.
 * Skipped unless TEST_DATABASE_URL is set. Never point it at a database you care about:
 * the test creates accounts and books in it.
 *
 *   createdb chessarena_test
 *   TEST_DATABASE_URL=postgresql://postgres:PASS@localhost:5432/chessarena_test npm test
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
const port = 3400 + Math.floor(Math.random() * 400);
const base = `http://127.0.0.1:${port}`;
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

/** Rows the API no longer makes: orders and requests from before card payments, which admins can still settle. */
async function inDatabase(work) {
  const client = new pg.Client({ connectionString: DB });
  await client.connect();
  try { return await work(client); } finally { await client.end(); }
}
async function olderRequest(cookie, { tier = 'pro', planId, days, amount, promoId = null }) {
  const { user } = (await call('GET', '/api/auth/me', { cookie })).data;
  return inDatabase(async client => (await client.query(
    "INSERT INTO bot_subscriptions(user_id,amount,currency,days,plan,tier,promo_id) VALUES($1,$2,'JOD',$3,$4,$5,$6) RETURNING id",
    [user.id, amount, days, planId, tier, promoId])).rows[0].id);
}

test('access control on the real API', { skip: !DB && 'set TEST_DATABASE_URL to a throwaway database' }, async t => {
  execFileSync(process.execPath, ['db/setup.js'], { cwd: root, env, stdio: 'ignore' });
  const server = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: process.env.TEST_VERBOSE ? 'inherit' : 'ignore' });
  t.after(() => server.kill());
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* starting */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }

  const email = `student-${Date.now()}@example.test`;
  const signup = await call('POST', '/api/auth/signup', { body: { name: 'Test Student', email, password: 'student-password' } });
  assert.equal(signup.status, 201);
  const student = signup.cookie;
  const admin = (await call('POST', '/api/auth/signin', { body: { email: adminEmail, password: adminPassword } })).cookie;
  assert.ok(admin, 'admin signs in');

  // An admin creates a paid course with real lesson content.
  const created = await call('POST', '/api/books', { cookie: admin, body: { title: 'Integration paid course', price: 9.99, status: 'draft' } });
  assert.equal(created.status, 201);
  const id = created.data.id;
  await fillTrial(id, admin);
  const lesson = await call('POST', `/api/books/${encodeURIComponent(id)}/lessons`, { cookie: admin, body: { title: 'Secret lesson', body: 'Paid words', pgn: '1. e4 e5', content: [{ type: 'text', text: 'Paid words' }] } });
  assert.equal(lesson.status, 201);
  assert.equal((await call('PATCH', `/api/books/${encodeURIComponent(id)}`, { cookie: admin, body: { status: 'published' } })).status, 200);

  await t.test('paid lesson content is hidden from someone who does not own it', async () => {
    for (const cookie of [student, '']) {
      const { data } = await call('GET', '/api/books', { cookie });
      const book = data.find(item => item.id === id);
      assert.ok(book, 'the published course is listed');
      const listed = book.lessons.find(item => item.title === 'Secret lesson');
      assert.equal(listed.text, '');
      assert.equal(listed.moves, '');
      assert.deepEqual(listed.content, []);
      assert.deepEqual(listed.pages, []);
      assert.equal(JSON.stringify(book).includes('Paid words'), false);
    }
  });

  await t.test('admins see their own content', async () => {
    const { data } = await call('GET', '/api/books?includeDrafts=1', { cookie: admin });
    assert.ok(JSON.stringify(data.find(item => item.id === id)).includes('Paid words'));
  });

  await t.test('students cannot use course management or admin routes', async () => {
    assert.equal((await call('POST', '/api/books', { cookie: student, body: { title: 'Nope' } })).status, 403);
    assert.equal((await call('PATCH', `/api/books/${encodeURIComponent(id)}`, { cookie: student, body: { title: 'Hacked' } })).status, 403);
    assert.equal((await call('DELETE', `/api/books/${encodeURIComponent(id)}`, { cookie: student })).status, 403);
    assert.equal((await call('GET', '/api/admin/users', { cookie: student })).status, 403);
    assert.equal((await call('PUT', '/api/settings', { cookie: student, body: { brand: { name: 'x' } } })).status, 403);
  });

  await t.test('a signed-in user can change their name, within limits', async () => {
    assert.equal((await call('PUT', '/api/account/name', { body: { name: 'Someone' } })).status, 401);
    assert.equal((await call('PUT', '/api/account/name', { cookie: student, body: { name: ' x ' } })).status, 400);
    const changed = await call('PUT', '/api/account/name', { cookie: student, body: { name: '  New   Name ' } });
    assert.equal(changed.status, 200);
    assert.equal(changed.data.user.name, 'New Name');
    assert.equal((await call('GET', '/api/auth/me', { cookie: student })).data.user.name, 'New Name');
    await call('PUT', '/api/account/name', { cookie: student, body: { name: 'Test Student' } });
  });

  await t.test('signed-out visitors are asked to sign in', async () => {
    assert.equal((await call('POST', '/api/books', { body: { title: 'Nope' } })).status, 401);
    assert.equal((await call('GET', '/api/progress')).status, 401);
  });

  await t.test('progress cannot be saved in a course the student does not own', async () => {
    const result = await call('PUT', `/api/progress/${encodeURIComponent(id)}`, { cookie: student, body: { lessonIndex: 0, pageIndex: 0, completed: true } });
    assert.equal(result.status, 403);
  });

  await t.test('the opening computer: only owners play, everyone sees it is there', async () => {
    const enc = encodeURIComponent;
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const afterE5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2';
    const moves = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'].map((san, i) => ({ san, color: i % 2 ? 'b' : 'w' }));
    const line = await call('POST', `/api/books/${enc(id)}/lessons`, { cookie: admin, body: { title: 'Italian line', content: [{ type: 'line', fen: start, moves, userColor: 'w' }] } });
    assert.equal(line.status, 201, JSON.stringify(line.data));
    const ask = (cookie, fen) => call('GET', `/api/books/${enc(id)}/practice/moves?fen=${enc(fen)}`, { cookie });

    assert.equal((await ask(admin, start)).status, 200, 'the author can try it before turning it on');
    assert.equal((await ask(student, start)).status, 404, 'off until the author turns it on');
    assert.equal((await call('PATCH', `/api/books/${enc(id)}`, { cookie: admin, body: { practice: { enabled: true, minRating: 300, maxRating: 1200 } } })).status, 400);
    assert.equal((await call('PATCH', `/api/books/${enc(id)}`, { cookie: admin, body: { practice: { enabled: true, minRating: 1000, maxRating: 1200 } } })).status, 200);

    const shelf = await call('GET', '/api/books', { cookie: '' });
    assert.deepEqual(shelf.data.find(b => b.id === id).practice, { enabled: true, minRating: 1000, maxRating: 1200, name: '' }, 'visitors see the feature');
    for (const cookie of ['', student]) {
      const locked = await ask(cookie, start);
      assert.equal(locked.status, 403);
      assert.equal(locked.data.locked, true);
    }
    assert.deepEqual((await ask(admin, start)).data.moves.map(m => m.uci), ['e2e4']);
    assert.deepEqual((await ask(admin, afterE5)).data.moves.map(m => m.san), ['Nf3']);
    assert.deepEqual((await ask(admin, '8/8/8/8/8/8/8/K6k w - - 0 1')).data.moves, [], 'positions outside the book have no moves');
    assert.equal((await call('GET', `/api/books/${enc(id)}/practice/summary`, { cookie: student })).status, 403);
    const summary = await call('GET', `/api/books/${enc(id)}/practice/summary`, { cookie: admin });
    assert.equal(summary.data.positions, 5);
    assert.deepEqual(summary.data.firstMoves, ['e4']);
  });

  await t.test('practice games are checked, kept in My games, and reviewable; admins see bot games', async () => {
    const enc = encodeURIComponent;
    const save = (cookie, game) => call('POST', `/api/books/${enc(id)}/practice/games`, { cookie, body: game });
    const mate = ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7'];
    assert.equal((await save('', { userColor: 'w', moves: mate })).status, 401, 'visitors are asked to sign in');
    assert.equal((await save(student, { userColor: 'w', moves: mate })).status, 403, 'only owners play');
    assert.equal((await save(admin, { userColor: 'w', moves: ['e2e5'] })).status, 400, 'illegal moves are refused');
    assert.equal((await save(admin, { userColor: 'w', moves: ['e2e4', 'e7e5'] })).status, 409, 'a game that goes on is not saved');
    const won = await save(admin, { userColor: 'w', moves: mate, mode: 'drill', rating: 1100, bookPlies: 4, mistakes: 1 });
    assert.equal(won.status, 201);
    assert.equal(won.data.result, 'win', 'the server decides the result from the moves');
    assert.equal(won.data.ending, 'checkmate');
    const resigned = await save(admin, { userColor: 'b', moves: ['e2e4'], resigned: true, rating: 1000 });
    assert.equal(resigned.data.result, 'loss');

    const mine = await call('GET', '/api/bot-games', { cookie: admin });
    const entry = mine.data.find(g => g.id === won.data.id);
    assert.deepEqual(entry.opponent, { kind: 'book', id, bookId: id, name: 'Integration paid course', book: 'Integration paid course', line: '', avatar: null, rating: 1100 });
    assert.deepEqual(entry.practice, { mode: 'drill', rating: 1100, bookPlies: 4, mistakes: 1 });
    assert.equal((await call('GET', '/api/bot-games', { cookie: student })).data.length, 0, 'each player sees only their own games');
    assert.equal((await call('GET', `/api/bot-games/${won.data.id}/analysis`, { cookie: admin })).status, 200, 'a practice game can be reviewed');
    assert.equal((await call('GET', `/api/bot-games/${won.data.id}/analysis`, { cookie: student })).status, 404, 'not by someone else');
    assert.equal((await call('GET', '/api/admin/bots/00000000-0000-4000-8000-000000000000/games', { cookie: student })).status, 403);
    assert.deepEqual((await call('GET', '/api/admin/bots/00000000-0000-4000-8000-000000000000/games', { cookie: admin })).data, []);
  });

  await t.test('the book bot: each lesson’s line, played and mastered', async () => {
    const enc = encodeURIComponent;
    const afterBc4 = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';
    const moves = ['Nf6', 'Ng5', 'd5'].map((san, i) => ({ san, color: i % 2 ? 'w' : 'b' }));
    const made = await call('POST', `/api/books/${enc(id)}/lessons`, { cookie: admin, body: { title: 'Two Knights', content: [{ type: 'line', fen: afterBc4, moves, userColor: 'b' }] } });
    assert.equal(made.status, 201, JSON.stringify(made.data));
    const twoKnights = String(made.data.id);
    assert.equal((await call('PATCH', `/api/books/${enc(id)}`, { cookie: admin, body: { practice: { enabled: true, minRating: 1000, maxRating: 1200, name: 'x'.repeat(41) } } })).status, 400, 'names are short');
    assert.equal((await call('PATCH', `/api/books/${enc(id)}`, { cookie: admin, body: { practice: { enabled: true, minRating: 1000, maxRating: 1200, name: '  Professor  Giuoco ' } } })).status, 200);

    const lines = (await call('GET', `/api/books/${enc(id)}/practice/lines`, { cookie: admin })).data;
    assert.equal(lines.bot.name, 'Professor Giuoco');
    const line = lines.lines.find(l => l.lessonId === twoKnights);
    assert.deepEqual(line.main, ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5', 'd5'], 'a lesson that starts later is reached through the book');
    assert.equal(line.side, 'b');
    assert.equal(line.mastered, false);
    const locked = (await call('GET', `/api/books/${enc(id)}/practice/lines`, { cookie: student })).data;
    assert.ok(locked.lines.some(l => l.lessonId === twoKnights));
    assert.ok(locked.lines.every(l => !l.main && !l.uci), 'people without the book do not get the lines');

    const ask = (fen, lineId) => call('GET', `/api/books/${enc(id)}/practice/moves?fen=${enc(fen)}${lineId ? `&line=${enc(lineId)}` : ''}`, { cookie: admin });
    assert.deepEqual((await ask(afterBc4, twoKnights)).data.moves.map(m => m.san), ['Nf6']);
    const italian = lines.lines.find(l => l.lessonId !== twoKnights).lessonId;
    assert.deepEqual((await ask(afterBc4, italian)).data.moves, [], "a lesson's line has only its own moves");
    assert.equal((await ask(afterBc4, 'no-such-lesson')).status, 404);

    const save = body => call('POST', `/api/books/${enc(id)}/practice/games`, { cookie: admin, body: { userColor: 'b', resigned: true, mode: 'drill', rating: 1000, lessonId: twoKnights, lessonTitle: 'Two Knights', botName: 'Professor Giuoco', ...body } });
    const short = await save({ moves: line.uci.slice(0, 6), mistakes: 0 });
    assert.equal(short.data.ending, 'resigned', 'stopping early is resigning');
    assert.equal(short.data.practice.mastered, false, 'stopping before the end of the line is not mastery');
    const sloppy = await save({ moves: line.uci, mistakes: 2 });
    assert.equal(sloppy.data.practice.mastered, false);
    const clean = await save({ moves: line.uci, mistakes: 0 });
    assert.equal(clean.data.practice.mastered, true);
    const stopped = await save({ moves: line.uci, mistakes: 0, resigned: false, stopped: true });
    assert.deepEqual([stopped.data.result, stopped.data.ending], ['draw', 'line'], 'after the whole line the student may stop');
    assert.equal((await save({ moves: line.uci.slice(0, 6), resigned: false, stopped: true })).status, 409, 'but not before');
    assert.equal(clean.data.opponent.name, 'Professor Giuoco');
    assert.equal(clean.data.opponent.line, 'Two Knights');
    assert.equal((await save({ moves: line.uci, lessonId: 'no-such-lesson' })).status, 400);
    const after = (await call('GET', `/api/books/${enc(id)}/practice/lines`, { cookie: admin })).data;
    assert.equal(after.lines.find(l => l.lessonId === twoKnights).mastered, true);
    const history = (await call('GET', '/api/bot-games', { cookie: admin })).data.find(g => g.id === clean.data.id);
    assert.equal(history.opponent.line, 'Two Knights');
  });

  await t.test('paid checkout does not grant access without a payment provider', async () => {
    const owned = (await call('GET', '/api/books', { cookie: student })).data.find(item => item.id === id).owned;
    assert.notEqual(owned, true);
  });

  await t.test('only a payment or a code that covers everything unlocks; older orders still need an admin', async () => {
    const clientId = `client-${Date.now()}`;
    const course = async title => {
      const made = await call('POST', '/api/books', { cookie: admin, body: { title, price: 10, status: 'draft' } });
      const bookId = encodeURIComponent(made.data.id);
      await call('POST', `/api/books/${bookId}/lessons`, { cookie: admin, body: { title: 'L', body: 'Paid', content: [{ type: 'text', text: 'Paid' }] } });
      await call('PATCH', `/api/books/${bookId}`, { cookie: admin, body: { status: 'published' } });
      return made.data.id;
    };
    const owns = async bookId => (await call('GET', '/api/books', { cookie: student })).data.find(item => item.id === bookId).owned === true;
    const [first, second, third] = [await course('Pay A'), await course('Pay B'), await course('Pay C')];

    // a cart with something to pay is not settled here, with or without a code
    assert.equal((await call('POST', '/api/cart', { cookie: student, body: { clientId, bookId: third } })).status, 200);
    const half = `HALF${Date.now() % 100000}`, all = `ALL${Date.now() % 100000}`;
    for (const [code, value] of [[half, 50], [all, 100]]) assert.equal((await call('POST', '/api/admin/promos', { cookie: admin, body: { code, type: 'percent', value } })).status, 201);
    assert.equal((await call('POST', '/api/orders', { cookie: student, body: { clientId } })).status, 409);
    assert.equal((await call('POST', '/api/orders', { cookie: student, body: { clientId, promoCode: half } })).status, 409);
    assert.equal(await owns(third), false);
    assert.equal((await call('GET', `/api/cart?clientId=${clientId}`, { cookie: student })).data.length, 1, 'the cart is kept');
    const free = await call('POST', '/api/orders', { cookie: student, body: { clientId, promoCode: all } });
    assert.equal(free.status, 201);
    assert.deepEqual(free.data.bookIds, [third]);
    assert.equal(await owns(third), true);
    assert.equal((await call('GET', '/api/admin/promos', { cookie: admin })).data.find(p => p.code === all).usedCount, 1);

    // orders placed before card payments: approved once, or rejected
    const me = (await call('GET', '/api/auth/me', { cookie: student })).data.user;
    const older = async bookId => inDatabase(client => createOrder(client, { user: me, clientKey: `user:${me.id}`, items: [{ id: bookId, title: 'Older', price: 10 }], price: { subtotal: 10, discount: 0, total: 10 }, currency: { code: 'JOD' } }));
    const placed = await older(first);
    assert.match(placed.reference, /^CA-[A-HJKMNP-Z2-9]{5}$/);
    assert.equal((await call('GET', '/api/admin/payments', { cookie: student })).status, 403);
    const listed = await call('GET', `/api/admin/payments?q=${placed.reference}`, { cookie: admin });
    assert.equal(listed.data.length, 1);
    assert.equal(await owns(first), false);
    assert.equal((await call('POST', `/api/admin/payments/${placed.id}/approve`, { cookie: student })).status, 403);
    assert.equal((await call('POST', `/api/admin/payments/${placed.id}/approve`, { cookie: admin })).status, 200);
    assert.equal((await call('POST', `/api/admin/payments/${placed.id}/approve`, { cookie: admin })).status, 409);
    assert.equal((await call('POST', `/api/admin/payments/${placed.id}/reject`, { cookie: admin })).status, 409);
    assert.equal(await owns(first), true);
    const rejected = await older(second);
    assert.equal((await call('POST', `/api/admin/payments/${rejected.id}/reject`, { cookie: admin })).status, 200);
    assert.equal(await owns(second), false);
    assert.equal((await call('GET', `/api/admin/payments?status=cancelled&q=${rejected.reference}`, { cookie: admin })).data.length, 1);

    // bot plans: the admin sets them, and confirms a request made before card payments
    const plansSaved = await call('PUT', '/api/admin/bot-settings', { cookie: admin, body: { enabled: true, plans: [{ days: 30, price: 5 }, { days: 90, price: 12, featured: true }, { days: 365, price: 40 }] } });
    assert.equal(plansSaved.status, 200);
    assert.deepEqual(plansSaved.data.plans.map(p => p.id), ['d30', 'd90', 'd365']);
    assert.equal((await call('PUT', '/api/admin/bot-settings', { cookie: admin, body: { plans: [] } })).status, 400);
    const publicPlans = (await call('GET', '/api/bot-settings')).data;
    assert.equal(publicPlans.plans.length, 3);
    assert.equal((await call('POST', '/api/bot-subscription', { cookie: student, body: { planId: 'd7' } })).status, 400);
    assert.equal((await call('POST', '/api/bot-subscription', { cookie: student, body: { planId: 'd90' } })).status, 409, 'paid by card');
    const request = await olderRequest(student, { planId: 'd90', days: 90, amount: 12 });
    assert.equal((await call('PATCH', `/api/admin/bot-subscriptions/${request}`, { cookie: admin, body: { action: 'confirm' } })).status, 200);
    const active = (await call('GET', '/api/bots/me', { cookie: student })).data.subscription;
    const days = Math.round((new Date(active.endsAt) - new Date(active.startsAt)) / 86400000);
    assert.equal(days, 90);
  });

  await t.test('CliQ on WhatsApp: only with a store number, and nothing unlocks until an admin approves', async () => {
    const clientId = `cliq-${Date.now()}`;
    const made = await call('POST', '/api/books', { cookie: admin, body: { title: 'Pay CliQ', price: 10, status: 'draft' } });
    const id = encodeURIComponent(made.data.id);
    await call('POST', `/api/books/${id}/lessons`, { cookie: admin, body: { title: 'Lesson', body: 'Paid', pgn: '1. e4 e5', content: [{ type: 'text', text: 'Paid' }] } });
    await call('PATCH', `/api/books/${id}`, { cookie: admin, body: { status: 'published' } });
    const owns = async () => (await call('GET', '/api/books', { cookie: student })).data.find(item => item.id === made.data.id).owned === true;
    const order = body => call('POST', '/api/orders', { cookie: student, body: { clientId, ...body } });
    assert.equal((await call('POST', '/api/cart', { cookie: student, body: { clientId, bookId: made.data.id } })).status, 200);

    const setNumber = (cookie, whatsapp) => call('PUT', '/api/admin/payments/settings', { cookie, body: { whatsapp } });
    await setNumber(admin, '');
    assert.equal((await order({ whatsapp: true })).status, 409, 'no number, no CliQ');
    assert.equal((await setNumber(student, '+962791234567')).status, 403);
    assert.equal((await setNumber(admin, '123')).status, 400);
    assert.equal((await setNumber(admin, '+962 79 123 4567')).data.whatsapp, '962791234567');
    assert.equal((await call('GET', '/api/settings')).data.payments.whatsapp, '962791234567');
    assert.equal((await order({})).status, 409, 'CliQ only when the buyer chose it');

    const placed = await order({ whatsapp: true });
    assert.equal(placed.status, 201);
    assert.equal(placed.data.pending, true);
    assert.equal(placed.data.total, 10);
    assert.ok(placed.data.whatsappUrl.startsWith('https://wa.me/962791234567?text='));
    assert.ok(decodeURIComponent(placed.data.whatsappUrl).includes(placed.data.reference));
    assert.equal(await owns(), false);
    const [waiting] = (await call('GET', `/api/admin/payments?q=${placed.data.reference}`, { cookie: admin })).data;
    assert.equal((await call('POST', `/api/admin/payments/${waiting.id}/approve`, { cookie: admin })).status, 200);
    assert.equal(await owns(), true);

    const buyer = (await call('POST', '/api/auth/signup', { body: { name: 'Cliq', email: `${clientId}@example.test`, password: 'cliq-password' } })).cookie;
    const ask = body => call('POST', '/api/bot-subscription', { cookie: buyer, body: { planId: 'd90', ...body } });
    assert.equal((await ask({})).status, 409);
    const sub = await ask({ whatsapp: true });
    assert.equal(sub.status, 201);
    assert.match(sub.data.pending.reference, /^CA-/);
    assert.equal(sub.data.pending.amount, 12);
    assert.ok(decodeURIComponent(sub.data.whatsappUrl).includes('Bot subscription · Pro · 3 months (90 days)'));
    assert.equal((await ask({ whatsapp: true })).status, 409, 'one waiting request at a time');
    const state = async () => (await call('GET', '/api/bots/me', { cookie: buyer })).data;
    assert.equal((await state()).subscription, null);
    assert.equal((await call('PATCH', `/api/admin/bot-subscriptions/${sub.data.pending.id}`, { cookie: admin, body: { action: 'confirm' } })).status, 200);
    assert.equal((await state()).subscription.tier, 'pro');
    await setNumber(admin, '');
  });

  await t.test('promo codes on bot subscriptions: scoped, discounted, counted once confirmed; 100% starts at once', async () => {
    const buyer = (await call('POST', '/api/auth/signup', { body: { name: 'Promo Buyer', email: `promo-${Date.now()}@example.test`, password: 'student-password' } })).cookie;
    const stamp = Date.now().toString(36).toUpperCase();
    const make = async body => (await call('POST', '/api/admin/promos', { cookie: admin, body: { type: 'percent', ...body } })).data;
    const usedCount = async code => (await call('GET', '/api/admin/promos', { cookie: admin })).data.find(p => p.code === code).usedCount;
    const courseCode = await make({ code: `CRS${stamp}`, value: 30 });
    assert.equal(courseCode.appliesTo, 'courses');
    const premiumCode = await make({ code: `PRM${stamp}`, value: 50, appliesTo: 'subscriptions', subTier: 'premium' });
    assert.equal(premiumCode.subTier, 'premium');
    const freeCode = await make({ code: `FRE${stamp}`, value: 100, appliesTo: 'subscriptions' });

    // a course code is refused on a subscription, and a subscription code in the cart
    const wrong = await call('POST', '/api/bot-subscription/promo', { cookie: buyer, body: { code: courseCode.code } });
    assert.equal(wrong.status, 409);
    assert.match(wrong.data.error, /is for courses/);
    const inCart = await call('POST', '/api/promo/check', { cookie: buyer, body: { clientId: `client-${stamp}`, code: premiumCode.code } });
    assert.equal(inCart.status, 409);
    assert.match(inCart.data.error, /chess bot subscriptions/);
    assert.equal((await call('POST', '/api/bot-subscription/promo', { body: { code: premiumCode.code } })).status, 401);

    const checked = await call('POST', '/api/bot-subscription/promo', { cookie: buyer, body: { code: premiumCode.code.toLowerCase() } });
    assert.equal(checked.status, 200);
    assert.equal(checked.data.subTier, 'premium');
    const wrongTier = await call('POST', '/api/bot-subscription', { cookie: buyer, body: { tier: 'pro', planId: 'd30', promoCode: premiumCode.code } });
    assert.equal(wrongTier.status, 409);
    assert.match(wrongTier.data.error, /only works for Premium/);

    // half price still has to be paid; the code is spent only when the subscription starts
    const premiumPrice = (await call('GET', '/api/bot-settings')).data.premiumPlans.find(p => p.id === 'd30').price;
    assert.equal((await call('POST', '/api/bot-subscription', { cookie: buyer, body: { tier: 'premium', planId: 'd30', promoCode: premiumCode.code } })).status, 409);
    const request = await olderRequest(buyer, { tier: 'premium', planId: 'd30', days: 30, amount: premiumPrice / 2, promoId: premiumCode.id });
    const queued = (await call('GET', '/api/admin/bot-subscriptions', { cookie: admin })).data.find(s => s.id === request);
    assert.equal(queued.promoCode, premiumCode.code);
    assert.equal(await usedCount(premiumCode.code), 0);
    // a paid course in the cart before Premium starts
    const paid = await call('POST', '/api/books', { cookie: admin, body: { title: 'Premium cart course', price: 12, status: 'draft' } });
    const paidId = encodeURIComponent(paid.data.id);
    await call('POST', `/api/books/${paidId}/lessons`, { cookie: admin, body: { title: 'L', body: 'Paid', content: [{ type: 'text', text: 'Paid' }] } });
    await call('PATCH', `/api/books/${paidId}`, { cookie: admin, body: { status: 'published' } });
    const cartId = `client-premium-${stamp}`;
    assert.equal((await call('POST', '/api/cart', { cookie: buyer, body: { clientId: cartId, bookId: paid.data.id } })).status, 200);
    assert.equal((await call('PATCH', `/api/admin/bot-subscriptions/${request}`, { cookie: admin, body: { action: 'confirm' } })).status, 200);
    assert.equal(await usedCount(premiumCode.code), 1);
    // Premium includes the course: it leaves the cart, and adding it again says why
    assert.deepEqual((await call('GET', `/api/cart?clientId=${cartId}`, { cookie: buyer })).data, []);
    const refused = await call('POST', '/api/cart', { cookie: buyer, body: { clientId: cartId, bookId: paid.data.id } });
    assert.equal(refused.status, 409);
    assert.equal(refused.data.reason, 'premium');
    assert.match(refused.data.error, /included in your Premium plan/);
    assert.equal((await call('GET', '/api/books', { cookie: buyer })).data.find(b => b.id === paid.data.id).owned, true);
    const again = await call('POST', '/api/bot-subscription/promo', { cookie: buyer, body: { code: premiumCode.code } });
    assert.equal(again.status, 409);
    assert.match(again.data.error, /already used/);

    // a 100% code needs no payment: active straight away, nothing pending
    const free = await call('POST', '/api/bot-subscription', { cookie: buyer, body: { tier: 'pro', planId: 'd30', promoCode: freeCode.code } });
    assert.equal(free.status, 201);
    assert.equal(free.data.activated, true);
    assert.ok(free.data.subscription);
    const me = (await call('GET', '/api/bots/me', { cookie: buyer })).data;
    assert.equal(me.pending, null);
    assert.equal(await usedCount(freeCode.code), 1);
    assert.equal((await call('POST', '/api/bot-subscription', { cookie: buyer, body: { tier: 'pro', planId: 'd30', promoCode: freeCode.code } })).status, 409);
  });

  await t.test('only learners who own a course can review it', async () => {
    assert.equal((await call('PUT', `/api/books/${encodeURIComponent(id)}/reviews`, { cookie: student, body: { rating: 5 } })).status, 403);
    const free = await call('POST', '/api/books', { cookie: admin, body: { title: 'Integration free course', price: 0, status: 'draft' } });
    const freeId = encodeURIComponent(free.data.id);
    await call('POST', `/api/books/${freeId}/lessons`, { cookie: admin, body: { title: 'Lesson', body: 'Free words', content: [{ type: 'text', text: 'Free words' }] } });
    await call('PATCH', `/api/books/${freeId}`, { cookie: admin, body: { status: 'published' } });
    assert.equal((await call('POST', `/api/books/${freeId}/enroll`, { cookie: student })).status < 300, true);
    // Studying a step marks today as a study day.
    assert.equal((await call('PUT', `/api/progress/${freeId}`, { cookie: student, body: { lessonIndex: 0, pageIndex: 0, completed: false } })).status, 200);
    const stats = await call('GET', '/api/stats', { cookie: student });
    assert.equal(stats.status, 200);
    assert.deepEqual(stats.data.days, [stats.data.today]);
    assert.equal(stats.data.weeklyGoal, 3);
    assert.equal((await call('PUT', '/api/stats/goal', { cookie: student, body: { weeklyGoal: 9 } })).status, 400);
    assert.equal((await call('PUT', '/api/stats/goal', { cookie: student, body: { weeklyGoal: 5 } })).data.weeklyGoal, 5);
    assert.equal((await call('PUT', `/api/books/${freeId}/reviews`, { cookie: student, body: { rating: 9 } })).status, 400);
    assert.equal((await call('PUT', `/api/books/${freeId}/reviews`, { cookie: student, body: { rating: 4, body: 'Clear and useful.' } })).status, 200);
    const listed = await call('GET', `/api/books/${freeId}/reviews`, { cookie: student });
    assert.equal(listed.data.count, 1);
    assert.equal(listed.data.average, 4);
    assert.equal(listed.data.reviews[0].mine, true);
    const book = (await call('GET', '/api/books')).data.find(item => item.id === free.data.id);
    assert.equal(book.reviews, 1);
    assert.equal(book.rating, 4);
    assert.equal((await call('DELETE', `/api/books/${freeId}`, { cookie: admin })).status, 200);
  });

  await t.test('game review: the player’s device sends the analysis; the server checks and stores it', async () => {
    const pg = (await import('pg')).default;
    const db = new pg.Pool({ connectionString: DB });
    try {
      const { rows: [me] } = await db.query('SELECT id FROM users WHERE email=$1', [email]);
      const { rows: [bot] } = await db.query("INSERT INTO bots(owner_id,name,source_platform,source_username) VALUES($1,'Review bot','pgn','x') RETURNING id", [me.id]);
      const { rows: [done] } = await db.query("INSERT INTO bot_games(bot_id,user_id,user_color,time_class,moves,status,result,ending) VALUES($1,$2,'w','blitz',$3,'finished','loss','resigned') RETURNING id", [bot.id, me.id, ['e2e4', 'e7e5']]);
      const { rows: [live] } = await db.query("INSERT INTO bot_games(bot_id,user_id,user_color,time_class,moves) VALUES($1,$2,'w','blitz','{}') RETURNING id", [bot.id, me.id]);
      const url = id => `/api/bot-games/${id}/analysis`;
      const line = (cp, pv) => ({ cp, lines: [{ cp, pv }] });
      const analysis = { depth: 14, positions: [line(20, ['e2e4']), line(25, ['e7e5']), line(20, ['g1f3'])] };
      assert.deepEqual((await call('GET', url(done.id), { cookie: student })).data, { status: 'none' });
      assert.equal((await call('POST', url(done.id), { cookie: student, body: { analysis: { ...analysis, positions: analysis.positions.slice(0, 2) } } })).status, 400, 'must cover every position');
      assert.equal((await call('POST', url(done.id), { cookie: student, body: { analysis: { ...analysis, positions: [line(20, ['e2e4']), line(25, ['zz99']), line(20, ['g1f3'])] } } })).status, 400, 'moves must be UCI');
      const saved = await call('POST', url(done.id), { cookie: student, body: { analysis } });
      assert.equal(saved.data.status, 'done');
      assert.equal((await call('GET', url(done.id), { cookie: student })).data.analysis.positions.length, 3);
      assert.equal((await call('POST', url(live.id), { cookie: student, body: { analysis } })).status, 409, 'an active game cannot be reviewed yet');
      assert.equal((await call('GET', url(done.id), { cookie: admin })).data.analysis.positions.length, 3, 'admins can open anyone’s game review');
      const listed = await call('GET', `/api/admin/bots/${bot.id}/games`, { cookie: admin });
      assert.deepEqual(listed.data.map(g => [g.id, g.player.name, g.opponent.name]).sort(), [[done.id, 'Test Student', 'Review bot'], [live.id, 'Test Student', 'Review bot']].sort());
      assert.equal((await call('GET', `/api/admin/bots/${bot.id}/games`, { cookie: student })).status, 403);
      assert.equal((await call('GET', url(done.id))).status, 401);
      await db.query('DELETE FROM bots WHERE id=$1', [bot.id]);
    } finally { await db.end(); }
  });

  await t.test('bots are built on the owner’s device: the server fetches games, then checks and stores the result', async () => {
    const { Chess } = await import('chess.js');
    // 24 short games by "Tester", deterministic
    let seed = 3; const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const pgns = [];
    for (let i = 0; i < 24; i++) {
      const c = new Chess();
      for (let ply = 0; ply < 24 && !c.isGameOver(); ply++) { const ms = c.moves(); c.move(ms[Math.floor(rand() * ms.length)]); }
      const white = i % 2 === 0;
      c.header('Event', 'Rated blitz game', 'White', white ? 'Tester' : `Opp${i}`, 'Black', white ? `Opp${i}` : 'Tester', 'Result', '1-0', 'TimeControl', '300+0', 'UTCDate', `2026.10.${String(1 + i).padStart(2, '0')}`, 'Site', `test-${i}`);
      pgns.push(c.pgn());
    }
    const created = await call('POST', '/api/bots', { cookie: student, body: { name: 'Tester bot', platform: 'pgn', pgn: pgns.join('\n\n'), player: 'Tester' } });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    const botId = created.data.id;
    let latest;
    for (let i = 0; i < 50; i++) { latest = (await call('GET', '/api/bots/me', { cookie: student })).data.bots[0].latest; if (latest.status !== 'queued' && latest.status !== 'fetching') break; await new Promise(r => setTimeout(r, 100)); }
    assert.equal(latest.status, 'waiting', 'games fetched, waiting for the owner’s device');
    const vid = latest.id;
    assert.equal((await call('GET', `/api/bot-versions/${vid}/source`, { cookie: admin })).status, 200, 'admins may build any bot');
    const source = await call('GET', `/api/bot-versions/${vid}/source`, { cookie: student });
    assert.equal(source.data.games.length, 24);
    assert.equal((await call('POST', `/api/bot-versions/${vid}/progress`, { cookie: student, body: { stage: 'engine', progress: 40 } })).status, 200);
    assert.equal((await call('GET', '/api/bots/me', { cookie: student })).data.bots[0].latest.status, 'analysing');
    const g = source.data.games[0];
    const decision = { gameId: g.id, ply: 0, fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', posKey: 'k', structKey: 's', materialKey: 'm', uci: 'e2e4', san: 'e4', phase: 'opening', timeClass: 'blitz', clockMs: null, split: 'train', context: {}, playedEval: 20, bestEval: 20, cpLoss: 0, tags: ['q:best'] };
    const result = { profile: { summary: {} }, model: { weights: { a: 0.5 }, temperatures: { all: 1 }, depth: 12, multipv: 4, timeClasses: ['blitz'] }, validation: { passed: true, agreement: 50 }, decisions: [decision] };
    assert.equal((await call('POST', `/api/bot-versions/${vid}/result`, { cookie: student, body: { ...result, decisions: [{ ...decision, gameId: '00000000-0000-0000-0000-000000000000' }] } })).status, 400, 'decisions must belong to this version’s games');
    assert.equal((await call('POST', `/api/bot-versions/${vid}/result`, { cookie: student, body: { ...result, model: { ...result.model, weights: { a: 'x' } } } })).status, 400, 'the model must be numbers');
    const stored = await call('POST', `/api/bot-versions/${vid}/result`, { cookie: student, body: result });
    assert.equal(stored.status, 200, JSON.stringify(stored.data));
    const bot = (await call('GET', `/api/bots/${botId}`, { cookie: student })).data;
    assert.ok(bot.active, 'the build is active');
    assert.equal((await call('POST', `/api/bot-versions/${vid}/result`, { cookie: student, body: result })).status, 409, 'a finished version cannot be overwritten');
    const brain = await call('GET', `/api/bots/${botId}/brain`, { cookie: student });
    assert.equal(brain.data.history.length, 1);

    // Live play: the server keeps the rules; the bot's move comes from the player's device.
    const game = (await call('POST', `/api/bots/${botId}/games`, { cookie: student, body: { color: 'w', clock: 'none' } })).data;
    assert.equal((await call('POST', `/api/bot-games/${game.id}/bot`, { cookie: student, body: { uci: 'e2e4', ply: 0 } })).status, 409, 'not the bot’s turn');
    const afterMine = await call('POST', `/api/bot-games/${game.id}/move`, { cookie: student, body: { uci: 'e2e4', ply: 0 } });
    assert.equal(afterMine.data.moves.length, 1, 'the server waits for the bot’s move');
    assert.equal((await call('POST', `/api/bot-games/${game.id}/bot`, { cookie: student, body: { uci: 'e2e4', ply: 1 } })).status, 400, 'an illegal bot move is refused');
    const afterBot = await call('POST', `/api/bot-games/${game.id}/bot`, { cookie: student, body: { uci: 'e7e5', ply: 1, reason: { probability: 80, sources: ['engine_best'], evil: 'x'.repeat(5000) } } });
    assert.equal(afterBot.data.moves.length, 2);
    assert.equal(afterBot.data.reasons.at(-1).probability, 80);
    assert.equal(afterBot.data.reasons.at(-1).evil, undefined, 'unknown reason fields are dropped');
  });

  await t.test('bot kinds and plans: Fast is free, In-depth needs Pro, Master needs Premium, extra bots need a subscription', async () => {
    const pg = (await import('pg')).default;
    const db = new pg.Pool({ connectionString: DB });
    try {
      const signupFree = await call('POST', '/api/auth/signup', { body: { name: 'Free Player', email: `free-${Date.now()}@example.test`, password: 'student-password' } });
      const free = signupFree.cookie;
      const { rows: [freeUser] } = await db.query("SELECT id FROM users WHERE email LIKE 'free-%@example.test' ORDER BY created_at DESC LIMIT 1");
      // a PGN file, so creating bots never reaches Lichess or Chess.com
      const { Chess } = await import('chess.js');
      const kinds = [];
      for (let i = 0; i < 25; i++) { const c = new Chess(); for (const m of ['d4', 'd5', 'c4', 'e6']) c.move(m); c.header('White', 'Kinds', 'Black', `K${i}`, 'Result', '1-0', 'TimeControl', '300+0', 'UTCDate', `2026.08.${String(1 + (i % 28)).padStart(2, '0')}`, 'Site', `kinds-${i}`); kinds.push(c.pgn()); }
      // then marked as a Lichess bot, so switching kinds later rebuilds it the usual way (the fetch fails in the background)
      const make = async (cookie, tier, name = 'Bot') => {
        const made = await call('POST', '/api/bots', { cookie, body: { name, platform: 'pgn', pgn: kinds.join('\n\n'), player: 'Kinds', tier } });
        if (made.status === 201) await db.query("UPDATE bots SET source_platform='lichess',source_username='nobody_here_123' WHERE id=$1", [made.data.id]);
        return made;
      };
      // creating a bot fetches its games in the background; wait for that to settle before faking a build
      const settled = async botId => {
        for (let i = 0; i < 300; i++) {
          const { rows } = await db.query("SELECT 1 FROM bot_versions WHERE bot_id=$1 AND status IN ('queued','fetching')", [botId]);
          if (!rows.length) return;
          await new Promise(r => setTimeout(r, 100));
        }
      };

      // In-depth or Master without a subscription is refused before anything is created
      const deep = await make(free, 'deep');
      assert.equal(deep.status, 402);
      assert.equal(deep.data.upgrade, 'pro');
      assert.equal((await make(free, 'master')).data.upgrade, 'premium');
      // one Fast bot is free; it is the account's free pick
      const first = await make(free, 'fast', 'Mine');
      assert.equal(first.status, 201, JSON.stringify(first.data));
      assert.equal(first.data.freePick, true);
      assert.equal(first.data.access.tier, 'fast');
      // a second bot needs a subscription
      const second = await make(free, 'fast', 'Second');
      assert.equal(second.status, 402);
      assert.equal(second.data.upgrade, 'pro');
      const me = (await call('GET', '/api/bots/me', { cookie: free })).data;
      assert.equal(me.bots.length, 1);
      assert.equal(me.limit, 1);

      // a ready Fast bot plays as often as you like, for free
      const botId = first.data.id;
      await settled(botId);
      const { rows: [{ vid }] } = await db.query('SELECT id AS vid FROM bot_versions WHERE bot_id=$1', [botId]);
      await db.query("UPDATE bot_versions SET status='ready',model='{\"timeClasses\":[\"blitz\"],\"depth\":12,\"multipv\":4}'::jsonb,profile='{}'::jsonb WHERE id=$1", [vid]);
      await db.query('UPDATE bots SET active_version_id=$2 WHERE id=$1', [botId, vid]);
      for (let i = 0; i < 3; i++) {
        const game = await call('POST', `/api/bots/${botId}/games`, { cookie: free, body: { color: 'w', clock: 'none' } });
        assert.equal(game.status, 201, `free game ${i + 1}: ${JSON.stringify(game.data)}`);
        await call('POST', `/api/bot-games/${game.data.id}/resign`, { cookie: free });
      }
      assert.equal((await call('POST', `/api/bots/${botId}/upgrade`, { cookie: free, body: { tier: 'deep' } })).status, 402, 'upgrading needs Pro');

      // With Pro: more bots, In-depth allowed; Master still needs Premium
      const { rows: [pro] } = await db.query("INSERT INTO bot_subscriptions(user_id,status,amount,currency,days,tier,starts_at,ends_at) VALUES($1,'active',5,'JOD',30,'pro',NOW(),NOW()+INTERVAL '30 days') RETURNING id", [freeUser.id]);
      const extra = await make(free, 'deep', 'Extra');
      assert.equal(extra.status, 201, JSON.stringify(extra.data));
      assert.equal(extra.data.freePick, false);
      assert.equal((await make(free, 'master')).status, 402, 'Master needs Premium');
      const extraId = extra.data.id;
      await settled(extraId);
      const { rows: [{ xv }] } = await db.query('SELECT id AS xv FROM bot_versions WHERE bot_id=$1', [extraId]);
      await db.query("UPDATE bot_versions SET status='ready',model='{\"timeClasses\":[\"blitz\"]}'::jsonb,profile='{}'::jsonb WHERE id=$1", [xv]);
      await db.query('UPDATE bots SET active_version_id=$2 WHERE id=$1', [extraId, xv]);
      assert.equal((await call('GET', `/api/bots/${extraId}`, { cookie: free })).data.access.canPlay, true);

      // The subscription ends: the In-depth bot is locked; the free Fast bot still plays
      await db.query("UPDATE bot_subscriptions SET ends_at=NOW()-INTERVAL '1 second' WHERE id=$1", [pro.id]);
      const locked = (await call('GET', `/api/bots/${extraId}`, { cookie: free })).data.access;
      assert.equal(locked.canPlay, false);
      assert.equal(locked.lockReason, 'pro');
      assert.equal((await call('POST', `/api/bots/${extraId}/games`, { cookie: free, body: { color: 'w' } })).status, 402);
      assert.equal((await call('GET', `/api/bots/${botId}`, { cookie: free })).data.access.canPlay, true);
      // switching the locked bot to Fast is allowed; while it is a Fast bot it still is not the free pick
      assert.equal((await call('POST', `/api/bots/${extraId}/fast`, { cookie: free })).status, 202);
      await settled(extraId);
      const { rows: [fv] } = await db.query("SELECT id FROM bot_versions WHERE bot_id=$1 AND tier='fast'", [extraId]);
      await db.query("UPDATE bot_versions SET status='archived' WHERE id=$1", [xv]);
      await db.query("UPDATE bot_versions SET status='ready',model='{\"timeClasses\":[\"blitz\"]}'::jsonb,profile='{}'::jsonb WHERE id=$1", [fv.id]);
      await db.query('UPDATE bots SET active_version_id=$2 WHERE id=$1', [extraId, fv.id]);
      const asFast = (await call('GET', `/api/bots/${extraId}`, { cookie: free })).data;
      assert.equal(asFast.access.lockReason, 'extra_bot');
      assert.ok(asFast.restorable, 'the In-depth version is kept to bring back');
      // "make this my free bot" moves the free pick (once a day)
      assert.equal((await call('POST', `/api/bots/${extraId}/free-pick`, { cookie: free })).status, 200);
      assert.equal((await call('GET', `/api/bots/${extraId}`, { cookie: free })).data.access.canPlay, true);
      assert.equal((await call('GET', `/api/bots/${botId}`, { cookie: free })).data.access.lockReason, 'extra_bot');
      assert.equal((await call('POST', `/api/bots/${botId}/free-pick`, { cookie: free })).status, 429);
      // restoring In-depth needs the subscription again
      assert.equal((await call('POST', `/api/bots/${extraId}/restore`, { cookie: free })).status, 402);
      await db.query("UPDATE bot_subscriptions SET ends_at=NOW()+INTERVAL '30 days' WHERE id=$1", [pro.id]);
      const restored = await call('POST', `/api/bots/${extraId}/restore`, { cookie: free });
      assert.equal(restored.status, 200, JSON.stringify(restored.data));
      assert.equal(restored.data.active.tier, 'deep');

      // Premium bought during Pro: starts now and keeps the Pro days left
      const premiumReq = await olderRequest(free, { tier: 'premium', planId: 'd30', days: 30, amount: 10 });
      assert.equal((await call('PATCH', `/api/admin/bot-subscriptions/${premiumReq}`, { cookie: admin, body: { action: 'confirm' } })).status, 200);
      const sub = (await call('GET', '/api/bots/me', { cookie: free })).data.subscription;
      assert.equal(sub.tier, 'premium');
      const premiumDays = (new Date(sub.endsAt) - Date.now()) / 86400000;
      assert.ok(premiumDays > 59 && premiumDays < 61, `30 Premium days + about 30 Pro days left, got ${premiumDays}`);
      assert.equal((await make(free, 'master', 'Big')).status, 201, 'Premium builds Master bots');

      // Premium opens every course the store sells; when it ends, the course locks again
      const course = () => call('GET', '/api/books', { cookie: free }).then(r => r.data.find(item => item.id === id));
      let book = await course();
      assert.equal(book.owned, true);
      assert.equal(book.includedWithPremium, true);
      assert.ok(JSON.stringify(book).includes('Paid words'), 'Premium shows the lesson');
      await db.query("UPDATE bot_subscriptions SET ends_at=NOW()-INTERVAL '1 second' WHERE user_id=$1", [freeUser.id]);
      book = await course();
      assert.equal(book.owned, false);
      assert.equal(JSON.stringify(book).includes('Paid words'), false);
      await db.query('DELETE FROM bots WHERE owner_id=$1', [freeUser.id]);
    } finally { await db.end(); }
  });

  await t.test('a build can arrive in parts', async () => {
    const pg = (await import('pg')).default;
    const db = new pg.Pool({ connectionString: DB });
    try {
      const { rows: [me] } = await db.query('SELECT id FROM users WHERE email=$1', [email]);
      const { rows: [bot] } = await db.query("INSERT INTO bots(owner_id,name,source_platform,source_username) VALUES($1,'Parts bot','pgn','x') RETURNING id", [me.id]);
      const { rows: [v] } = await db.query("INSERT INTO bot_versions(bot_id,version,source,status,tier) VALUES($1,1,'upload','analysing','master') RETURNING id", [bot.id]);
      const { rows: [g] } = await db.query("INSERT INTO bot_source_games(version_id,platform,external_id,time_class,player_color,result,split,pgn) VALUES($1,'pgn','p1','blitz','w','win','train','1. e4') RETURNING id", [v.id]);
      const d = { gameId: g.id, ply: 0, fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', posKey: 'k', structKey: 's', materialKey: 'm', uci: 'e2e4', san: 'e4', phase: 'opening', timeClass: 'blitz', clockMs: null, split: 'train', context: {}, playedEval: 20, bestEval: 20, cpLoss: 0, tags: [] };
      const url = `/api/bot-versions/${v.id}`;
      assert.equal((await call('POST', `${url}/decisions`, { cookie: student, body: { part: 0, decisions: [d, { ...d, ply: 2 }] } })).status, 200);
      assert.equal((await call('POST', `${url}/decisions`, { cookie: student, body: { part: 1, decisions: [{ ...d, ply: 4 }] } })).status, 200);
      const result = { profile: { summary: {} }, model: { weights: { a: 0.5 }, temperatures: { all: 1 }, depth: 12, multipv: 4 }, validation: { passed: true } };
      assert.equal((await call('POST', `${url}/result`, { cookie: student, body: { ...result, decisionCount: 5 } })).status, 409, 'a missing part is noticed');
      assert.equal((await call('POST', `${url}/decisions`, { cookie: student, body: { part: 0, decisions: [d] } })).status, 200, 'part 0 starts over');
      const stored = await call('POST', `${url}/result`, { cookie: student, body: { ...result, decisionCount: 1 } });
      assert.equal(stored.status, 200, JSON.stringify(stored.data));
      const { rows: [done] } = await db.query('SELECT decision_count FROM bot_versions WHERE id=$1', [v.id]);
      assert.equal(done.decision_count, 1);
      await db.query('DELETE FROM bots WHERE id=$1', [bot.id]);
    } finally { await db.end(); }
  });

  await t.test('the first 3 lessons of every book are the free trial', async () => {
    const pg = (await import('pg')).default;
    const db = new pg.Pool({ connectionString: DB });
    try {
      const book = await call('POST', '/api/books', { cookie: admin, body: { title: 'Trial test', price: 5, status: 'draft', language: 'en' } });
      const base = `/api/books/${encodeURIComponent(book.data.id)}`;
      const add = async (chapterTitle, title) => {
        const made = await call('POST', `${base}/lessons`, { cookie: admin, body: { chapterTitle, title, text: `secret ${title}`, content: [{ type: 'text', text: 'x' }] } });
        assert.equal(made.status, 201, JSON.stringify(made.data));
      };
      for (const [chapter, title] of [['A', '1'], ['A', '2'], ['B', '3'], ['B', '4'], ['B', '5']]) await add(chapter, title);
      const rows = async () => (await db.query('SELECT l.id,l.title,l.is_preview,l.chapter_id FROM lessons l JOIN chapters c ON c.id=l.chapter_id WHERE c.book_id=$1 ORDER BY c.position,l.position', [book.data.id])).rows;
      const free = async () => (await rows()).filter(l => l.is_preview).map(l => l.title);
      assert.deepEqual(await free(), ['1', '2', '3'], 'counted across chapters');

      const [one, , three, four, five] = await rows();
      const saved = await call('PATCH', `${base}/lessons/${four.id}`, { cookie: admin, body: { title: '4', text: 'secret 4', pages: [{ title: 'P', blocks: [{ type: 'text', text: 'x' }] }], preview: true } });
      assert.equal(saved.status, 200, JSON.stringify(saved.data));
      assert.deepEqual(await free(), ['1', '2', '3'], 'saving a lesson cannot open it');

      assert.equal((await call('PATCH', `${base}/chapters/${three.chapter_id}/lessons/order`, { cookie: admin, body: { ids: [five.id, three.id, four.id] } })).status, 200);
      assert.deepEqual(await free(), ['1', '2', '5'], 'a lesson moved away is locked again');
      assert.equal((await call('DELETE', `${base}/lessons/${one.id}`, { cookie: admin })).status, 200);
      assert.deepEqual(await free(), ['2', '5', '3'], 'the next lesson takes the place of a deleted one');
      const chapters = (await db.query('SELECT id FROM chapters WHERE book_id=$1 ORDER BY position', [book.data.id])).rows.map(c => c.id); // with the empty one every book starts with
      assert.equal((await call('PATCH', `${base}/chapters/order`, { cookie: admin, body: { ids: chapters.reverse() } })).status, 200);
      assert.deepEqual(await free(), ['5', '3', '4'], 'and when chapters are moved');

      assert.equal((await call('PATCH', base, { cookie: admin, body: { status: 'published' } })).status, 200);
      const list = (await call('GET', '/api/books')).data;
      const seen = (list.books || list).find(b => b.id === book.data.id).lessons;
      assert.deepEqual(seen.map(l => [l.title, l.isPreview === true, Boolean(l.text)]), [['5', true, true], ['3', true, true], ['4', true, true], ['2', false, false]], 'a visitor gets the text of the trial lessons only');
      await call('DELETE', base, { cookie: admin });
    } finally { await db.end(); }
  });

  await t.test('admins set every plan in one place: prices, lengths and what each plan includes', async () => {
    const current = (await call('GET', '/api/bot-settings')).data;
    const body = { enabled: true, plans: [{ days: 30, price: 6 }, { days: 365, price: 50, featured: true }], premiumPlans: [{ days: 30, price: 15, featured: true }], limits: { fastGames: 25, deepGames: 150, masterGames: 1000, proBots: 2, maxBots: 3 } };
    assert.equal((await call('PUT', '/api/admin/bot-settings', { cookie: student, body })).status, 403, 'only admins');
    const saved = await call('PUT', '/api/admin/bot-settings', { cookie: admin, body });
    assert.equal(saved.status, 200, JSON.stringify(saved.data));
    const pub = (await call('GET', '/api/bot-settings')).data;
    assert.deepEqual(pub.limits, body.limits);
    assert.deepEqual(pub.plans.map(p => [p.days, p.price]), [[30, 6], [365, 50]]);
    assert.equal(pub.premiumPlans[0].price, 15);
    assert.equal((await call('PUT', '/api/admin/bot-settings', { cookie: admin, body: { ...body, limits: { ...body.limits, fastGames: 5 } } })).status, 400, 'out of range');
    assert.equal((await call('PUT', '/api/admin/bot-settings', { cookie: admin, body: { ...body, limits: { ...body.limits, fastGames: 180, deepGames: 100 } } })).status, 400, 'Fast cannot learn from more games than In-depth');
    const me = (await call('GET', '/api/bots/me', { cookie: student })).data;
    assert.deepEqual(me.games, { fast: 25, deep: 150, master: 1000 });
    // a new Fast bot learns from the saved number of games
    const { Chess } = await import('chess.js');
    const pgns = [];
    for (let i = 0; i < 30; i++) { const c = new Chess(); for (const m of ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5']) c.move(m); c.header('White', 'Limit', 'Black', `O${i}`, 'Result', '1-0', 'TimeControl', '300+0', 'UTCDate', `2026.09.${String(1 + (i % 28)).padStart(2, '0')}`, 'Site', `lim-${i}`); pgns.push(c.pgn()); }
    const pg = (await import('pg')).default;
    const db = new pg.Pool({ connectionString: DB });
    try {
      const { rows: [u] } = await db.query('SELECT id FROM users WHERE email=$1', [email]);
      await db.query('DELETE FROM bots WHERE owner_id=$1', [u.id]);
      const bot = await call('POST', '/api/bots', { cookie: student, body: { name: 'Limit bot', platform: 'pgn', pgn: pgns.join('\n\n'), player: 'Limit', tier: 'fast' } });
      assert.equal(bot.status, 201, JSON.stringify(bot.data));
      let v;
      for (let i = 0; i < 50; i++) { ({ rows: [v] } = await db.query('SELECT status,game_count FROM bot_versions WHERE bot_id=$1', [bot.data.id])); if (v.status === 'waiting') break; await new Promise(r => setTimeout(r, 100)); }
      assert.equal(v.game_count, 25);
      await db.query('DELETE FROM bots WHERE owner_id=$1', [u.id]);
    } finally { await db.end(); }
    await call('PUT', '/api/admin/bot-settings', { cookie: admin, body: { enabled: current.enabled, plans: current.plans, premiumPlans: current.premiumPlans, limits: current.limits } });
  });

  await t.test('chess events: review, verified organizers, registration with a waitlist', async () => {
    const person = async name => (await call('POST', '/api/auth/signup', { body: { name, email: `${name.toLowerCase()}-${Date.now()}@example.test`, password: 'player-password' } })).cookie;
    const organizer = await person('Organizer');
    const alice = await person('Alice');
    const bob = await person('Bob');
    const day = 86400000;
    const event = {
      title: 'Integration Open', summary: 'Rapid swiss in the club.', kind: 'tournament', timeZone: 'Asia/Amman',
      startsAt: new Date(Date.now() + 10 * day).toISOString(), endsAt: new Date(Date.now() + 10 * day + 6 * 3600000).toISOString(),
      mode: 'in_person', country: 'JO', city: 'Amman', venue: 'Club hall', mapUrl: 'https://www.google.com/maps/@31.95,35.91,15z',
      joinMode: 'register', maxParticipants: 2, waitlist: true, price: 5, currency: 'JOD', paymentInfo: 'Pay at the door.', formFields: ['rating'],
    };
    // A draft is the organizer's alone.
    const draft = await call('POST', '/api/chess-events', { cookie: organizer, body: event });
    assert.equal(draft.status, 201, JSON.stringify(draft.data));
    const eid = draft.data.id;
    assert.equal(draft.data.mapQuery, '31.95,35.91');
    assert.equal((await call('GET', `/api/chess-events/${eid}`)).status, 404, 'hidden from the public');
    assert.equal((await call('PATCH', `/api/chess-events/${eid}`, { cookie: alice, body: event })).status, 403, 'others cannot edit');
    assert.equal((await call('POST', '/api/chess-events', { cookie: organizer, body: { ...event, endsAt: event.startsAt } })).status, 400);

    // Submitted, rejected with a reason, sent again, approved.
    assert.equal((await call('POST', `/api/chess-events/${eid}/submit`, { cookie: organizer })).data.reviewStatus, 'pending');
    assert.equal((await call('POST', `/api/admin/chess-events/${eid}/approve`, { cookie: alice })).status, 403);
    assert.equal((await call('POST', `/api/admin/chess-events/${eid}/reject`, { cookie: admin, body: {} })).status, 400, 'a reason is required');
    assert.equal((await call('POST', `/api/admin/chess-events/${eid}/reject`, { cookie: admin, body: { note: 'Add the prizes.' } })).data.reviewStatus, 'rejected');
    assert.equal((await call('GET', `/api/chess-events/${eid}`, { cookie: organizer })).data.reviewNote, 'Add the prizes.');
    await call('POST', `/api/chess-events/${eid}/submit`, { cookie: organizer });
    assert.equal((await call('GET', '/api/admin/chess-events', { cookie: admin })).data.events.some(e => e.id === eid), true, 'in the queue');
    assert.equal((await call('POST', `/api/admin/chess-events/${eid}/approve`, { cookie: admin })).status, 200);
    assert.ok((await call('GET', '/api/chess-events?when=all')).data.events.some(e => e.id === eid), 'in the list of all events');
    const listed = await call('GET', '/api/chess-events');
    const card = listed.data.events.find(e => e.id === eid);
    assert.ok(card, 'listed publicly');
    assert.equal(card.phase, 'open');
    assert.equal(listed.data.countries.includes('JO'), true);

    // Two places, then the waitlist; nobody's personal details leak.
    const join = (cookie, name) => call('POST', `/api/chess-events/${eid}/register`, { cookie, body: { name, email: `${name}@example.test`, phone: '0790000000', answers: { rating: '1500' } } });
    assert.equal((await call('POST', `/api/chess-events/${eid}/register`, { body: {} })).status, 401);
    assert.equal((await join(alice, 'alice')).data.state, 'confirmed');
    assert.equal((await join(alice, 'alice')).status, 409, 'only once');
    assert.equal((await join(student, 'sam')).data.state, 'confirmed');
    const waiting = await join(bob, 'bob');
    assert.equal(waiting.data.state, 'waitlisted');
    assert.equal(waiting.data.position, 1);
    const publicPage = await call('GET', `/api/chess-events/${eid}`);
    assert.equal(publicPage.data.confirmed, 2);
    assert.equal(publicPage.data.phase, 'waitlist');
    assert.equal(JSON.stringify(publicPage.data).includes('alice@example.test'), false);
    assert.equal((await call('GET', `/api/chess-events/${eid}/registrations`, { cookie: alice })).status, 403);
    const list = await call('GET', `/api/chess-events/${eid}/registrations`, { cookie: organizer });
    assert.equal(list.data.registrations.length, 3);
    assert.equal(list.data.registrations[0].answers.rating, 1500);
    const csv = await fetch(`${base}/api/chess-events/${eid}/registrations?format=csv`, { headers: { cookie: organizer } });
    assert.match(await csv.text(), /alice@example\.test/);

    // Alice leaves: Bob moves up. The limit can't drop below the people confirmed.
    assert.equal((await call('DELETE', `/api/chess-events/${eid}/register`, { cookie: alice })).status, 200);
    assert.equal((await call('GET', `/api/chess-events/${eid}`, { cookie: bob })).data.mine.state, 'confirmed');
    assert.equal((await call('PATCH', `/api/chess-events/${eid}`, { cookie: organizer, body: { ...event, maxParticipants: 1 } })).status, 400);
    const bobRow = list.data.registrations.find(r => r.email === 'bob@example.test');
    assert.equal((await call('PATCH', `/api/chess-events/${eid}/registrations/${bobRow.id}`, { cookie: organizer, body: { paid: true } })).data.paid, true);
    assert.equal((await call('DELETE', `/api/chess-events/${eid}`, { cookie: organizer })).status, 409, 'people are registered: cancel instead');

    // The organizer adds people by hand; only the name is needed, and the limit still holds.
    const addPerson = body => call('POST', `/api/chess-events/${eid}/registrations`, { cookie: organizer, body });
    assert.equal((await call('POST', `/api/chess-events/${eid}/registrations`, { cookie: alice, body: { name: 'Mallory' } })).status, 403);
    const full = await addPerson({ name: 'Walk-in Wafa' });
    assert.equal(full.status, 409, 'both places are taken');
    assert.equal(full.data.field, 'state');
    const queued = await addPerson({ name: 'Walk-in Wafa', phone: '+962 79 000 0001', state: 'waitlisted' });
    assert.equal(queued.status, 201, JSON.stringify(queued.data));
    assert.equal(queued.data.state, 'waitlisted');
    assert.equal(queued.data.manual, true);
    assert.equal((await addPerson({ name: 'Copy', email: 'BOB@example.test', state: 'waitlisted' })).status, 409, 'same email twice');
    await call('PATCH', `/api/chess-events/${eid}`, { cookie: organizer, body: { ...event, maxParticipants: 5 } });
    const placed = await addPerson({ name: 'Rami', answers: { rating: '1720' }, paid: true });
    assert.equal(placed.data.state, 'confirmed');
    assert.equal(placed.data.paid, true);
    assert.equal(placed.data.answers.rating, 1720);
    const csvAgain = await (await fetch(`${base}/api/chess-events/${eid}/registrations?format=csv`, { headers: { cookie: organizer } })).text();
    assert.match(csvAgain, /"Rami","","","confirmed","yes"/);

    // Hiding the count: visitors see the phase, not the number; the organizer still sees it.
    await call('PATCH', `/api/chess-events/${eid}`, { cookie: organizer, body: { ...event, maxParticipants: 5, showRegistered: false, pairing: 'swiss', rounds: 5, roundsNote: 'Two rounds on Friday, three on Saturday.' } });
    const hidden = await call('GET', `/api/chess-events/${eid}`);
    assert.equal(hidden.data.confirmed, null);
    assert.equal(hidden.data.showRegistered, false);
    assert.equal(hidden.data.rounds, 5);
    assert.equal(hidden.data.roundsNote, 'Two rounds on Friday, three on Saturday.');
    assert.equal((await call('GET', '/api/chess-events')).data.events.find(e => e.id === eid).confirmed, null);
    assert.ok((await call('GET', `/api/chess-events/${eid}`, { cookie: organizer })).data.confirmed >= 3);

    // Joining by contacting the organizer: no sign-up form here, the links show on the page.
    const contactEvent = { ...event, joinMode: 'contact', maxParticipants: 5, showRegistered: false };
    assert.equal((await call('PATCH', `/api/chess-events/${eid}`, { cookie: organizer, body: contactEvent })).status, 400, 'a public event needs a way to reach the organizer');
    assert.equal((await call('PATCH', `/api/chess-events/${eid}`, { cookie: organizer, body: { ...contactEvent, joinContact: { whatsapp: '+962 79 123 4567', instagram: '@ammanchess' } } })).status, 200);
    const contactPage = await call('GET', `/api/chess-events/${eid}`);
    assert.equal(contactPage.data.joinMode, 'contact');
    assert.deepEqual(contactPage.data.joinContact, { whatsapp: '+962 79 123 4567', instagram: 'https://www.instagram.com/ammanchess/' });
    assert.equal((await join(bob, 'bob')).status, 409, 'no sign-up form in contact mode');
    assert.equal((await addPerson({ name: 'Messaged on WhatsApp' })).status, 201, 'the organizer still adds people');

    // Each event may name its own organizer; the profile and the other events keep theirs.
    const profileName = (await call('GET', '/api/organizers/me', { cookie: organizer })).data.name;
    const other = await call('POST', '/api/chess-events', { cookie: organizer, body: { ...event, title: 'Integration Other Event' } });
    assert.equal((await call('PATCH', `/api/chess-events/${eid}`, { cookie: organizer, body: { ...contactEvent, joinContact: { whatsapp: '+962 79 123 4567' }, organizerName: 'Jordan Chess Company', contactPhone: '+962 6 555 0000' } })).status, 200);
    const named = await call('GET', `/api/chess-events/${eid}`);
    assert.equal(named.data.organizer.name, 'Jordan Chess Company');
    assert.equal(named.data.organizer.verified, false);
    assert.equal(named.data.contactPhone, '+962 6 555 0000');
    assert.equal((await call('GET', `/api/chess-events/${other.data.id}`, { cookie: organizer })).data.organizer.name, profileName, 'other events keep the profile name');
    assert.equal((await call('GET', '/api/organizers/me', { cookie: organizer })).data.name, profileName, 'the profile is unchanged');
    assert.ok((await call('GET', '/api/chess-events?q=Jordan%20Chess')).data.events.some(e => e.id === eid), 'searchable by its organizer name');
    await call('DELETE', `/api/chess-events/${other.data.id}`, { cookie: organizer });

    // Organizer profile, verification and suspension.
    const me = await call('GET', '/api/organizers/me', { cookie: organizer });
    assert.equal((await call('PUT', '/api/organizers/me', { cookie: organizer, body: { ...me.data, name: 'Integration Club', handle: 'admin' } })).status, 400, 'reserved handle');
    const handle = `club-${Date.now().toString(36)}`;
    assert.equal((await call('PUT', '/api/organizers/me', { cookie: organizer, body: { ...me.data, name: 'Integration Club', type: 'club', handle } })).status, 200);
    const profile = await call('GET', `/api/organizers/${handle}`);
    assert.equal(profile.data.name, 'Integration Club');
    assert.equal(profile.data.upcoming.length, 1);
    assert.equal(JSON.stringify(profile.data).includes('verifiedNote'), false);
    assert.equal((await call('POST', `/api/admin/organizers/${me.data.id}/verify`, { cookie: admin, body: { note: 'Called the club.' } })).status, 200);
    const second = await call('POST', '/api/chess-events', { cookie: organizer, body: { ...event, title: 'Integration Blitz' } });
    assert.equal((await call('POST', `/api/chess-events/${second.data.id}/submit`, { cookie: organizer })).data.reviewStatus, 'approved', 'verified organizers go live at once');
    assert.equal((await call('GET', `/api/chess-events/${second.data.id}`)).data.organizer.verified, true);
    // An event that is over: listed under All (after what's coming) and Past, never by default or as open to join.
    await inDatabase(client => client.query("UPDATE chess_events SET starts_at=NOW()-INTERVAL '3 days',ends_at=NOW()-INTERVAL '2 days',registration_closes_at=NULL WHERE id=$1", [second.data.id]));
    const ids = async query => (await call('GET', `/api/chess-events${query}`)).data.events.map(e => e.id);
    const everything = await ids('?when=all');
    assert.ok(everything.includes(eid) && everything.indexOf(eid) < everything.indexOf(second.data.id), 'all: upcoming first, then past');
    for (const query of ['', '?when=upcoming', '?when=all&open=1']) assert.equal((await ids(query)).includes(second.data.id), false, `no past event in "${query}"`);
    assert.deepEqual([(await ids('?when=past')).includes(second.data.id), (await ids('?when=past')).includes(eid)], [true, false]);
    assert.equal((await call('POST', `/api/admin/organizers/${me.data.id}/suspend`, { cookie: admin, body: {} })).status, 200);
    assert.equal((await call('GET', `/api/chess-events/${eid}`)).status, 404, 'a suspended organizer\'s events are hidden');
    assert.equal((await call('GET', `/api/organizers/${handle}`)).status, 404);
    await call('POST', `/api/admin/organizers/${me.data.id}/unsuspend`, { cookie: admin, body: {} });
    assert.equal((await call('DELETE', `/api/chess-events/${eid}`, { cookie: admin })).status, 200, 'an admin may delete');
    assert.equal((await call('DELETE', `/api/chess-events/${second.data.id}`, { cookie: organizer })).status, 200);
  });

  await t.test('Guess the Elo: one free daily game for everyone, ratings hidden until the guess, more games with Pro', async () => {
    const pg = (await import('pg')).default;
    const db = new pg.Pool({ connectionString: DB });
    try {
      const today = new Date().toISOString().slice(0, 10); // no time zone header: the server uses UTC
      const moves = 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Nb8 d4 Nbd7 c4 c6 cxb5 axb5 Nc3 Bb7 Bg5 b4 Nb1 h6 Bh4 c5 dxe5 Nxe4'.split(' ');
      const add = (hash, daily, w, b) => db.query("INSERT INTO elo_games(daily_date,band,time_class,time_control,moves,result,termination,white_rating,black_rating,source_hash) VALUES($1,'club','rapid','600',$2,'1-0','resigned',$3,$4,$5) RETURNING id", [daily, moves, w, b, hash]);
      await db.query('DELETE FROM elo_games WHERE daily_date=$1', [today]);
      const { rows: [daily] } = await add(`it-daily-${Date.now()}`, today, 1450, 1500);
      const { rows: [extra] } = await add(`it-pool-${Date.now()}`, null, 1600, 1650);

      const visitor = `it-visitor-${Date.now()}`;
      const first = await call('GET', `/api/guess-elo/daily?clientId=${visitor}`);
      assert.equal(first.status, 200);
      assert.equal(first.data.game.id, daily.id);
      assert.equal(first.data.played, null);
      assert.equal(/1450|1500|rating/i.test(JSON.stringify(first.data.game)), false, 'no ratings before the guess');
      assert.equal((await call('POST', `/api/guess-elo/${daily.id}/guess`, { body: { white: 99, black: 1500, clientId: visitor } })).status, 400);
      const guessed = await call('POST', `/api/guess-elo/${daily.id}/guess`, { body: { white: 1500, black: 1500, clientId: visitor } });
      assert.equal(guessed.status, 200);
      assert.deepEqual(guessed.data.truth, { white: 1450, black: 1500 });
      assert.equal(guessed.data.score, 88 + 100);
      assert.equal(guessed.data.verdict, 'spot_on');
      const again = await call('POST', `/api/guess-elo/${daily.id}/guess`, { body: { white: 3000, black: 3000, clientId: visitor } });
      assert.equal(again.data.guess.white, 1500, 'the first guess stands');
      assert.equal((await call('POST', `/api/guess-elo/${extra.id}/guess`, { body: { white: 1500, black: 1500, clientId: visitor } })).status, 401, 'visitors get the daily game only');

      // signing in keeps the visitor's guess; more games need Pro
      const gEmail = `elo-${Date.now()}@example.test`;
      const player = (await call('POST', '/api/auth/signup', { body: { name: 'Elo Player', email: gEmail, password: 'elo-password-123' } })).cookie;
      const mine = await call('GET', `/api/guess-elo/daily?clientId=${visitor}`, { cookie: player });
      assert.equal(mine.data.played.guess.white, 1500);
      assert.equal(mine.data.stats.played, 1);
      assert.equal(mine.data.access.pro, false);
      assert.equal((await call('POST', '/api/guess-elo/next', { cookie: player })).status, 402);
      assert.equal((await call('POST', `/api/guess-elo/${extra.id}/guess`, { cookie: player, body: { white: 1500, black: 1500 } })).status, 402);
      const { rows: [u] } = await db.query('SELECT id FROM users WHERE email=$1', [gEmail]);
      await db.query("INSERT INTO bot_subscriptions(user_id,status,amount,currency,days,tier,starts_at,ends_at) VALUES($1,'active',5,'JOD',30,'pro',NOW(),NOW()+INTERVAL '30 days')", [u.id]);
      const next = await call('POST', '/api/guess-elo/next', { cookie: player });
      assert.equal(next.status, 200);
      assert.equal(next.data.game.id, extra.id);
      assert.equal(next.data.game.daily, false);
      assert.equal(/1600|1650/.test(JSON.stringify(next.data.game)), false);
      assert.equal((await call('POST', '/api/guess-elo/next', { cookie: player })).data.game.id, extra.id, 'an unanswered game comes back');
      const proGuess = await call('POST', `/api/guess-elo/${extra.id}/guess`, { cookie: player, body: { white: 1600, black: 1700 } });
      assert.deepEqual(proGuess.data.truth, { white: 1600, black: 1650 });
      assert.equal(proGuess.data.stats.played, 2);
      assert.equal((await call('POST', '/api/guess-elo/next', { cookie: player })).status, 503, 'no unseen game left yet');
      const crowd = await call('POST', `/api/guess-elo/${daily.id}/guess`, { body: { white: 1700, black: 1300, clientId: `${visitor}-2` } });
      assert.deepEqual(crowd.data.crowd, { players: 2, white: 1600, black: 1400 });
    } finally {
      await db.end();
    }
  });

  await t.test('Road to Queen: results are saved per learner, only for puzzles they can open', async () => {
    const enc = encodeURIComponent;
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const puzzle = key => ({ id: key, type: 'exercise', title: '', explanation: 'Solve it', exercise: { version: 1, startingFen: start, userColor: 'w', root: { id: 'root', children: [{ id: 'm1', san: 'e4', accepted: true, children: [] }] } } });
    const road = (await call('POST', '/api/books', { cookie: admin, body: { title: 'Road course', price: 5, status: 'draft' } })).data.id;
    const free = await call('POST', `/api/books/${enc(road)}/lessons`, { cookie: admin, body: { title: 'Free', content: [puzzle('free-1')] } });
    assert.equal(free.status, 201, JSON.stringify(free.data));
    await fillTrial(road, admin, 2);
    await call('POST', `/api/books/${enc(road)}/lessons`, { cookie: admin, body: { title: 'Paid', content: [puzzle('paid-1'), puzzle('paid-2')] } });
    await call('PATCH', `/api/books/${enc(road)}`, { cookie: admin, body: { status: 'published' } });
    const path = `/api/books/${enc(road)}/road`;

    const listed = (await call('GET', '/api/books', { cookie: student })).data.find(b => b.id === road);
    assert.equal(listed.lessons.find(l => l.title === 'Paid').puzzleCount, 2, 'visitors see how many puzzles a paid lesson holds');
    assert.equal(JSON.stringify(listed).includes('paid-1'), false);

    assert.equal((await call('GET', path)).status, 401);
    assert.equal((await call('POST', path, { body: { results: {} } })).status, 401);
    const first = await call('POST', path, { cookie: student, body: { results: { 'free-1': { s: 3, a: false }, 'paid-1': { s: 3, a: false }, nonsense: { s: 2, a: true } } } });
    assert.equal(first.status, 200);
    assert.deepEqual(first.data.results, { 'free-1': { s: 3, a: false } }, 'paid and unknown puzzles are left out');
    const worse = await call('POST', path, { cookie: student, body: { results: { 'free-1': { s: 1, a: true } } } });
    assert.deepEqual(worse.data.results['free-1'], { s: 3, a: true }, 'the best result stays, the second chance is kept');
    for (const body of [{ results: { 'free-1': { s: 9, a: true } } }, { run: { mode: 'other', score: 0, timeline: [] } }, { run: { mode: 'three_lives', score: 2, timeline: [5] } }, { run: { mode: 'three_lives', score: 2, timeline: [5, 9] } }])
      assert.equal((await call('POST', path, { cookie: student, body })).status, 400, JSON.stringify(body));

    await call('POST', path, { cookie: admin, body: { run: { mode: 'three_minutes', score: 2, timeline: [900, 2000] } } });
    const runs = (await call('POST', path, { cookie: admin, body: { run: { mode: 'three_minutes', score: 1, timeline: [300] } } })).data.runs;
    assert.deepEqual(runs.three_minutes, { best: 2, timeline: [900, 2000], plays: 2 }, 'a lower score keeps the best run');
    assert.deepEqual((await call('GET', path, { cookie: student })).data.runs, {}, 'runs belong to one learner');
    assert.equal((await call('POST', '/api/books/nope/road', { cookie: student, body: { results: {} } })).status, 404);
  });

  await t.test('a book\'s free puzzles open without its lessons', async () => {
    const enc = encodeURIComponent;
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const puzzle = key => ({ id: key, type: 'exercise', title: '', explanation: `Solve ${key}`, exercise: { version: 1, startingFen: start, userColor: 'w', root: { id: 'root', children: [{ id: 'm1', san: 'e4', accepted: true, children: [] }] } } });
    const book = (await call('POST', '/api/books', { cookie: admin, body: { title: 'Free puzzles course', price: 5, status: 'draft' } })).data.id;
    await fillTrial(book, admin);
    await call('POST', `/api/books/${enc(book)}/lessons`, { cookie: admin, body: { title: 'Paid', content: [puzzle('open-me'), puzzle('keep-me')] } });
    await call('PATCH', `/api/books/${enc(book)}`, { cookie: admin, body: { status: 'published' } });
    const managed = (await call('GET', '/api/books?includeDrafts=1', { cookie: admin })).data.find(b => b.id === book);
    const { lessonPuzzles } = await import('../src/courses/lessonPuzzles.js');
    const [open, closed] = lessonPuzzles(managed.lessons.find(item => item.title === 'Paid')).map(item => item.key);
    assert.equal((await call('PATCH', `/api/books/${enc(book)}`, { cookie: admin, body: { freePuzzles: [open] } })).status, 200);
    const listed = (await call('GET', '/api/books')).data.find(b => b.id === book);
    const text = JSON.stringify(listed);
    assert.ok(text.includes('Solve open-me'));
    assert.equal(text.includes('Solve keep-me'), false);
    const saved = await call('POST', `/api/books/${enc(book)}/road`, { cookie: student, body: { results: { [open]: { s: 3, a: false }, [closed]: { s: 3, a: false } } } });
    assert.deepEqual(Object.keys(saved.data.results), [open]);
  });

  await t.test('Puzzles: import, ratings and rematches', async () => {
    const { PUZZLE_EXAMPLE_TEXT } = await import('../src/import/puzzleTemplate.js');
    const post = (path, cookie, body = {}) => call('POST', path, { cookie, body });
    for (const cookie of ['', student]) {
      assert.ok([401, 403].includes((await post('/api/puzzle-packs/import', cookie, { text: PUZZLE_EXAMPLE_TEXT })).status));
      assert.ok([401, 403].includes((await call('GET', '/api/puzzle-packs', { cookie })).status));
    }
    assert.equal((await call('GET', '/api/puzzles')).data.total, 0);
    const bad = await post('/api/puzzle-packs/import', admin, { text: PUZZLE_EXAMPLE_TEXT.replace('CORRECT MOVES: Rd8#', 'CORRECT MOVES: Rd9#') });
    assert.equal(bad.status, 400);
    assert.match(bad.data.error, /^Line \d+/);
    const check = await post('/api/puzzle-packs/import', admin, { text: PUZZLE_EXAMPLE_TEXT, check: true });
    assert.equal(check.data.pack, null);
    assert.equal((await call('GET', '/api/puzzles')).data.total, 0, 'checking adds nothing');
    const added = await post('/api/puzzle-packs/import', admin, { text: PUZZLE_EXAMPLE_TEXT });
    assert.equal(added.status, 201);
    const total = added.data.added;
    assert.ok(total >= 6);
    const again = await post('/api/puzzle-packs/import', admin, { text: PUZZLE_EXAMPLE_TEXT });
    assert.deepEqual([again.data.id, again.data.added, again.data.updated], [added.data.id, 0, total], 'the same file is never doubled');

    // visitors
    const overview = (await call('GET', '/api/puzzles')).data;
    assert.equal(overview.total, total);
    assert.equal(overview.me, null);
    assert.equal((await post('/api/puzzles/next', '', { theme: 'fork' })).status, 401, 'a rating needs an account');

    // an account starts at the bottom, by itself
    assert.deepEqual([(await call('GET', '/api/puzzles', { cookie: student })).data.me.rating, (await call('GET', '/api/puzzles', { cookie: student })).data.me.played], [300, 0]);
    assert.equal((await post('/api/puzzles/next', student, { theme: 'nope' })).status, 400);
    const opener = (await post('/api/puzzles/next', student, { theme: 'fork', language: 'en' })).data.puzzle;
    assert.ok(opener.themes.includes('fork'));
    assert.equal((await post(`/api/puzzles/${opener.id}/result`, '', { result: 'win' })).status, 401);
    const begun = await post(`/api/puzzles/${opener.id}/result`, student, { result: 'win' });
    assert.equal(begun.data.me.rating, 300 + begun.data.delta);
    assert.ok(begun.data.delta > 0);

    const first = (await post('/api/puzzles/next', student, { language: 'en' })).data.puzzle;
    assert.notEqual(first.id, opener.id, 'a puzzle is not met twice');
    const lost = await post(`/api/puzzles/${first.id}/result`, student, { result: 'loss', called: true });
    assert.ok(lost.data.delta < 0);
    assert.equal(lost.data.rematches.waiting, 1);
    assert.equal((await post(`/api/puzzles/${first.id}/result`, student, { result: 'loss' })).data.delta, 0, 'losing again costs nothing');
    assert.equal((await post('/api/puzzles/next', student, { mode: 'rematch' })).data.puzzle, null, 'not at once: that would be memory');
    const pg = (await import('pg')).default;
    const db = new pg.Client({ connectionString: DB });
    await db.connect();
    try { await db.query("UPDATE puzzle_attempts SET created_at=NOW()-INTERVAL '2 days'"); } finally { await db.end(); }
    const rematch = await post('/api/puzzles/next', student, { mode: 'rematch' });
    assert.equal(rematch.data.puzzle.id, first.id);
    assert.equal(rematch.data.rematch.owed, -lost.data.delta);
    const won = await post(`/api/puzzles/${first.id}/result`, student, { result: 'win' });
    assert.equal(won.data.me.rating, begun.data.me.rating, 'the lost points are back');
    assert.equal((await post(`/api/puzzles/${first.id}/result`, student, { result: 'win' })).data.delta, 0, 'only once');

    for (let i = 0; i < total; i++) {
      const { data } = await post('/api/puzzles/next', student);
      if (data.replay) break;
      await post(`/api/puzzles/${data.puzzle.id}/result`, student, { result: 'draw' });
    }
    const replay = (await post('/api/puzzles/next', student)).data;
    assert.equal(replay.replay, true, 'when all are played, old ones come back for practice');
    assert.equal((await post(`/api/puzzles/${replay.puzzle.id}/result`, student, { result: 'win' })).data.delta, 0);

    // the Studio
    const list = (await call('GET', `/api/puzzle-packs/${added.data.id}/puzzles`, { cookie: admin })).data;
    assert.equal(list.length, total);
    const patch = (id, body, cookie = admin) => call('PATCH', `/api/puzzles/${id}`, { cookie, body });
    assert.equal((await patch(list[0].id, { hidden: true }, student)).status, 403);
    assert.equal((await patch(list[0].id, { min: 900, max: 800 })).status, 400);
    assert.equal((await patch(list[0].id, { themes: ['nope'] })).status, 400);
    const moved = (await patch(list[0].id, { min: 1000, max: 1200, themes: ['pin'], hidden: true })).data;
    assert.deepEqual([moved.rating, moved.themes, moved.hidden], [1100, ['pin'], true]);
    assert.equal((await call('GET', '/api/puzzles')).data.total, total - 1);
    assert.equal((await call('GET', `/api/puzzle-packs/${added.data.id}/source`, { cookie: admin })).data.text, PUZZLE_EXAMPLE_TEXT);
    await call('PATCH', `/api/puzzle-packs/${added.data.id}`, { cookie: admin, body: { published: false } });
    assert.equal((await call('GET', '/api/puzzles')).data.total, 0, 'a hidden pack is gone for players');
    assert.equal((await post('/api/puzzles/next', student)).data.puzzle, null);
    const starter = await post('/api/puzzle-packs/starter', admin);
    assert.equal(starter.status, 201, JSON.stringify(starter.data));
    assert.ok(starter.data.added > 1300);
    const target = (await post('/api/puzzles/next', student, { theme: 'mate1' })).data.puzzle;
    assert.ok(Math.abs(target.rating - won.data.me.rating) < 150, 'a puzzle close to the rating');
    assert.equal((await call('DELETE', `/api/puzzle-packs/${added.data.id}`, { cookie: admin })).status, 200);
  });

  await t.test('Puzzles: the Studio manages categories and the library', async () => {
    const get = path => call('GET', path, { cookie: admin });
    const put = (categories, move, cookie = admin) => call('PUT', '/api/puzzle-categories', { cookie, body: { categories, move } });
    const many = (body, cookie = admin) => call('POST', '/api/puzzle-library', { cookie, body });
    const start = (await get('/api/puzzle-categories')).data;
    for (const cookie of ['', student]) {
      assert.ok([401, 403].includes((await call('GET', '/api/puzzle-categories', { cookie })).status));
      assert.ok([401, 403].includes((await put(start.categories, {}, cookie)).status));
      assert.ok([401, 403].includes((await call('GET', '/api/puzzle-library', { cookie })).status));
      assert.ok([401, 403].includes((await many({ ids: [], action: 'hide' }, cookie)).status));
    }
    assert.deepEqual(start.categories.find(item => item.key === 'defend').themes.map(item => item.key), ['stopmate', 'defcheck', 'defence', 'counter']);
    for (const key of ['stopmate', 'defcheck', 'defence', 'counter']) assert.ok(start.counts[key].puzzles > 30, key);

    // a new category with an empty sub-category is not on the page until it holds puzzles
    const mine = { key: 'mine', name: 'Coach picks', nameAr: 'اختيارات المدرب', color: 'teal', themes: [{ key: 'rook-tricks', name: 'Rook tricks', about: 'Lines.', art: 'one-rook' }] };
    const grown = await put([mine, ...start.categories]);
    assert.equal(grown.status, 200, JSON.stringify(grown.data));
    const page = async () => (await call('GET', '/api/puzzles')).data.categories;
    assert.equal((await page()).some(item => item.key === 'mine'), false);

    // fill it from the library
    const found = (await get('/api/puzzle-library?themes=skewer&min=600&max=1000')).data;
    assert.ok(found.ids.length > 5 && found.puzzles.every(puzzle => puzzle.themes.includes('skewer') && puzzle.rating >= 600 && puzzle.rating < 1000));
    assert.equal((await many({ ids: found.ids, action: 'move', theme: 'nope' })).status, 400);
    assert.equal((await many({ ids: found.ids, action: 'move', theme: 'rook-tricks', from: 'skewer' })).data.changed, found.ids.length);
    assert.equal((await get('/api/puzzle-library?themes=rook-tricks')).data.ids.length, found.ids.length);
    const shown = await page();
    assert.deepEqual([shown[0].name, shown[0].nameAr, shown[0].themes[0].name], ['Coach picks', 'اختيارات المدرب', 'Rook tricks']);
    assert.ok((await call('POST', '/api/puzzles/next', { cookie: student, body: { theme: 'rook-tricks' } })).data.puzzle);

    // hidden from the page, and from playing
    const listed = (await get('/api/puzzle-categories')).data.categories;
    await put(listed.map(item => (item.key === 'mine' ? { ...item, hidden: true } : item)));
    assert.equal((await page()).some(item => item.key === 'mine'), false);
    assert.equal((await call('POST', '/api/puzzles/next', { cookie: student, body: { theme: 'rook-tricks' } })).status, 400);

    // deleting asks where the puzzles go
    const without = listed.filter(item => item.key !== 'mine');
    assert.match((await put(without)).data.error, /still holds/);
    const gone = await put(without, { 'rook-tricks': 'skewer' });
    assert.equal(gone.status, 200);
    assert.equal(gone.data.counts.skewer.puzzles, start.counts.skewer.puzzles);

    // many puzzles at once
    const ids = found.ids.slice(0, 3);
    assert.equal((await many({ ids, action: 'hide' })).data.changed, 3);
    assert.equal((await get('/api/puzzle-library?status=hidden')).data.ids.length, 3);
    assert.equal((await many({ ids, action: 'show' })).data.changed, 3);
    assert.equal((await many({ ids, action: 'delete' })).data.changed, 3);
    assert.equal((await get('/api/puzzle-categories')).data.total, start.total - 3);
    assert.equal((await put([])).status, 400);
  });

  await t.test('Partners: hidden until an admin shows the page', async () => {
    const read = cookie => call('GET', '/api/partners', { cookie });
    const put = (cookie, body) => call('PUT', '/api/partners', { cookie, body });
    const inSitemap = async () => (await (await fetch(`${base}/sitemap.xml`)).text()).includes('/partners<');
    assert.equal((await call('GET', '/api/settings')).data.partnersVisible, false, 'off by default');
    for (const cookie of ['', student]) {
      assert.equal((await read(cookie)).status, 404);
      assert.ok([401, 403].includes((await put(cookie, { visible: true, items: [] })).status), 'only admins change it');
    }
    const saved = await put(admin, { items: [{ id: 'one', name: 'Royal Club', link: 'royal.example', info: 'A club.' }] });
    assert.deepEqual([saved.status, saved.data.visible, saved.data.items[0].link], [200, false, 'https://royal.example/']);
    assert.equal((await put(admin, { items: [{ name: 'X', link: 'javascript:alert(1)' }] })).status, 400);
    assert.equal((await put(admin, { visible: 'yes' })).status, 400);
    assert.equal((await read('')).status, 404, 'saving does not show it');
    assert.equal(await inSitemap(), false);

    assert.equal((await put(admin, { visible: true })).data.items.length, 1, 'showing keeps the list');
    assert.equal((await read('')).data.items[0].name, 'Royal Club');
    assert.equal((await call('GET', '/api/settings')).data.partnersVisible, true);
    assert.equal(await inSitemap(), true);
    await put(admin, { visible: false });
    assert.equal((await read(student)).status, 404);
  });

  await t.test('the admin can delete the course', async () => {
    assert.equal((await call('DELETE', `/api/books/${encodeURIComponent(id)}`, { cookie: admin })).status, 200);
  });
});
