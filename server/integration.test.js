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

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DB = process.env.TEST_DATABASE_URL;
const port = 3400 + Math.floor(Math.random() * 400);
const base = `http://127.0.0.1:${port}`;
const adminEmail = 'integration-admin@example.test';
const adminPassword = 'integration-password-123';
const env = { ...process.env, DATABASE_URL: DB, API_PORT: String(port), API_HOST: '127.0.0.1', ADMIN_EMAIL: adminEmail, ADMIN_PASSWORD: adminPassword, SMTP_URL: '', PAYMENTS_MODE: 'disabled' };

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
  const lesson = await call('POST', `/api/books/${encodeURIComponent(id)}/lessons`, { cookie: admin, body: { title: 'Secret lesson', body: 'Paid words', pgn: '1. e4 e5', content: [{ type: 'text', text: 'Paid words' }] } });
  assert.equal(lesson.status, 201);
  assert.equal((await call('PATCH', `/api/books/${encodeURIComponent(id)}`, { cookie: admin, body: { status: 'published' } })).status, 200);

  await t.test('paid lesson content is hidden from someone who does not own it', async () => {
    for (const cookie of [student, '']) {
      const { data } = await call('GET', '/api/books', { cookie });
      const book = data.find(item => item.id === id);
      assert.ok(book, 'the published course is listed');
      const listed = book.lessons[0];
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

  await t.test('signed-out visitors are asked to sign in', async () => {
    assert.equal((await call('POST', '/api/books', { body: { title: 'Nope' } })).status, 401);
    assert.equal((await call('GET', '/api/progress')).status, 401);
  });

  await t.test('progress cannot be saved in a course the student does not own', async () => {
    const result = await call('PUT', `/api/progress/${encodeURIComponent(id)}`, { cookie: student, body: { lessonIndex: 0, pageIndex: 0, completed: true } });
    assert.equal(result.status, 403);
  });

  await t.test('paid checkout does not grant access without a payment provider', async () => {
    const owned = (await call('GET', '/api/books', { cookie: student })).data.find(item => item.id === id).owned;
    assert.notEqual(owned, true);
  });

  await t.test('CliQ checkout on WhatsApp: pending until an admin approves', async () => {
    const clientId = `client-${Date.now()}`;
    const course = async title => {
      const made = await call('POST', '/api/books', { cookie: admin, body: { title, price: 10, status: 'draft' } });
      const bookId = encodeURIComponent(made.data.id);
      await call('POST', `/api/books/${bookId}/lessons`, { cookie: admin, body: { title: 'L', body: 'Paid', content: [{ type: 'text', text: 'Paid' }] } });
      await call('PATCH', `/api/books/${bookId}`, { cookie: admin, body: { status: 'published' } });
      return made.data.id;
    };
    const owns = async bookId => (await call('GET', '/api/books', { cookie: student })).data.find(item => item.id === bookId).owned === true;
    const addToCart = async bookId => assert.equal((await call('POST', '/api/cart', { cookie: student, body: { clientId, bookId } })).status, 200);
    const [first, second, third] = [await course('Pay A'), await course('Pay B'), await course('Pay C')];

    // no WhatsApp number: paid checkout stays off
    await call('PUT', '/api/admin/payments/settings', { cookie: admin, body: { whatsapp: '' } });
    await addToCart(first);
    assert.equal((await call('POST', '/api/orders', { cookie: student, body: { clientId } })).status, 503);
    assert.equal(await owns(first), false);

    // only admins manage payments
    assert.equal((await call('PUT', '/api/admin/payments/settings', { cookie: student, body: { whatsapp: '+962791234567' } })).status, 403);
    assert.equal((await call('GET', '/api/admin/payments', { cookie: student })).status, 403);
    assert.equal((await call('PUT', '/api/admin/payments/settings', { cookie: admin, body: { whatsapp: '123' } })).status, 400);
    assert.equal((await call('PUT', '/api/admin/payments/settings', { cookie: admin, body: { whatsapp: '+962 79 123 4567' } })).data.whatsapp, '962791234567');
    assert.equal((await call('GET', '/api/settings')).data.payments.whatsapp, '962791234567');

    // checkout creates a pending order with a WhatsApp link, and grants nothing yet
    const placed = await call('POST', '/api/orders', { cookie: student, body: { clientId, language: 'ar' } });
    assert.equal(placed.status, 201);
    assert.equal(placed.data.pending, true);
    assert.match(placed.data.reference, /^CA-[A-Z0-9]{5}$/);
    assert.equal(placed.data.total, 10);
    assert.ok(placed.data.whatsappUrl.startsWith('https://wa.me/962791234567?text='));
    assert.ok(decodeURIComponent(placed.data.whatsappUrl).includes(placed.data.reference));
    assert.equal(await owns(first), false);
    assert.deepEqual((await call('GET', `/api/cart?clientId=${clientId}`, { cookie: student })).data, []);
    const mine = (await call('GET', '/api/orders', { cookie: student })).data.find(o => o.reference === placed.data.reference);
    assert.equal(mine.status, 'pending_payment');

    // the admin finds it by reference, approves once, and the course unlocks
    const listed = await call('GET', `/api/admin/payments?q=${placed.data.reference}`, { cookie: admin });
    assert.equal(listed.data.length, 1);
    const orderId = listed.data[0].id;
    assert.equal((await call('POST', `/api/admin/payments/${orderId}/approve`, { cookie: student })).status, 403);
    assert.equal((await call('POST', `/api/admin/payments/${orderId}/approve`, { cookie: admin })).status, 200);
    assert.equal((await call('POST', `/api/admin/payments/${orderId}/approve`, { cookie: admin })).status, 409);
    assert.equal((await call('POST', `/api/admin/payments/${orderId}/reject`, { cookie: admin })).status, 409);
    assert.equal(await owns(first), true);

    // a rejected order grants nothing
    await addToCart(second);
    const rejected = await call('POST', '/api/orders', { cookie: student, body: { clientId } });
    const rejectedId = (await call('GET', `/api/admin/payments?q=${rejected.data.reference}`, { cookie: admin })).data[0].id;
    assert.equal((await call('POST', `/api/admin/payments/${rejectedId}/reject`, { cookie: admin })).status, 200);
    assert.equal(await owns(second), false);
    assert.equal((await call('GET', `/api/admin/payments?status=cancelled&q=${rejected.data.reference}`, { cookie: admin })).data.length, 1);

    // a promo lowers the total, and is only counted as used once the order is approved
    const code = `HALF${Date.now() % 100000}`;
    assert.equal((await call('POST', '/api/admin/promos', { cookie: admin, body: { code, type: 'percent', value: 50 } })).status, 201);
    await addToCart(third);
    const discounted = await call('POST', '/api/orders', { cookie: student, body: { clientId, promoCode: code } });
    assert.equal(discounted.data.total, 5);
    const usedCount = async () => (await call('GET', '/api/admin/promos', { cookie: admin })).data.find(p => p.code === code).usedCount;
    assert.equal(await usedCount(), 0);
    const discountedId = (await call('GET', `/api/admin/payments?q=${discounted.data.reference}`, { cookie: admin })).data[0].id;
    await call('POST', `/api/admin/payments/${discountedId}/approve`, { cookie: admin });
    assert.equal(await usedCount(), 1);
    assert.equal(await owns(third), true);

    // bot plans: the admin sets them, a person picks one and pays on WhatsApp, the admin confirms
    const plansSaved = await call('PUT', '/api/admin/bot-settings', { cookie: admin, body: { enabled: true, plans: [{ days: 30, price: 5 }, { days: 90, price: 12, featured: true }, { days: 365, price: 40 }] } });
    assert.equal(plansSaved.status, 200);
    assert.deepEqual(plansSaved.data.plans.map(p => p.id), ['d30', 'd90', 'd365']);
    assert.equal((await call('PUT', '/api/admin/bot-settings', { cookie: admin, body: { plans: [] } })).status, 400);
    const publicPlans = (await call('GET', '/api/bot-settings')).data;
    assert.equal(publicPlans.plans.length, 3);
    assert.equal(publicPlans.whatsapp, '962791234567');
    assert.equal((await call('POST', '/api/bot-subscription', { cookie: student, body: { whatsapp: true, planId: 'd7' } })).status, 400);
    const sub = await call('POST', '/api/bot-subscription', { cookie: student, body: { whatsapp: true, planId: 'd90', language: 'en' } });
    assert.equal(sub.status, 201);
    assert.match(sub.data.pending.reference, /^CA-/);
    assert.equal(sub.data.pending.amount, 12);
    assert.equal(sub.data.pending.days, 90);
    assert.ok(sub.data.whatsappUrl.startsWith('https://wa.me/962791234567'));
    assert.ok(decodeURIComponent(sub.data.whatsappUrl).includes('Bot subscription · 3 months (90 days)'));
    const me = (await call('GET', '/api/bots/me', { cookie: student })).data;
    assert.equal(me.pending.reference, sub.data.pending.reference);
    assert.equal(me.pending.plan, 'd90');
    assert.equal((await call('PATCH', `/api/admin/bot-subscriptions/${sub.data.pending.id}`, { cookie: admin, body: { action: 'confirm' } })).status, 200);
    const active = (await call('GET', '/api/bots/me', { cookie: student })).data.subscription;
    const days = Math.round((new Date(active.endsAt) - new Date(active.startsAt)) / 86400000);
    assert.equal(days, 90);
    await call('PUT', '/api/admin/payments/settings', { cookie: admin, body: { whatsapp: '' } });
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
      assert.equal((await call('GET', url(done.id), { cookie: admin })).status, 404, 'someone else’s game is not found, even for an admin');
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
    for (let i = 0; i < 50; i++) { latest = (await call('GET', '/api/bots/me', { cookie: student })).data.bot.latest; if (latest.status !== 'queued' && latest.status !== 'fetching') break; await new Promise(r => setTimeout(r, 100)); }
    assert.equal(latest.status, 'waiting', 'games fetched, waiting for the owner’s device');
    const vid = latest.id;
    assert.equal((await call('GET', `/api/bot-versions/${vid}/source`, { cookie: admin })).status, 200, 'admins may build any bot');
    const source = await call('GET', `/api/bot-versions/${vid}/source`, { cookie: student });
    assert.equal(source.data.games.length, 24);
    assert.equal((await call('POST', `/api/bot-versions/${vid}/progress`, { cookie: student, body: { stage: 'engine', progress: 40 } })).status, 200);
    assert.equal((await call('GET', '/api/bots/me', { cookie: student })).data.bot.latest.status, 'analysing');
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

  await t.test('the admin can delete the course', async () => {
    assert.equal((await call('DELETE', `/api/books/${encodeURIComponent(id)}`, { cookie: admin })).status, 200);
  });
});
