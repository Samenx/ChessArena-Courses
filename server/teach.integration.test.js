/**
 * Starting to teach: who may, the limits, imports into their own books, and their profile.
 * Runs against a real server and a THROWAWAY database, like server/integration.test.js.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DB = process.env.TEST_DATABASE_URL;
const port = 3400 + Math.floor(Math.random() * 250); // fetch refuses 3659
const base = `http://127.0.0.1:${port}`;
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const adminEmail = 'integration-admin@example.test';
const adminPassword = 'integration-password-123';
const env = { ...process.env, DATABASE_URL: DB, API_PORT: String(port), API_HOST: '127.0.0.1', ADMIN_EMAIL: adminEmail, ADMIN_PASSWORD: adminPassword, SMTP_URL: 'smtp://127.0.0.1:1', MAIL_FROM: 'test@example.test', MEDIA_DIR: process.env.MEDIA_DIR || path.join(root, 'uploads-test'), PAYMENTS_MODE: 'disabled', GUESS_ELO_FETCH: 'off', PUZZLE_STARTER: 'off' };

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

/** What no route does: confirming an address, old rows. */
async function inDatabase(work) {
  const client = new pg.Client({ connectionString: DB });
  await client.connect();
  try { return await work(client); } finally { await client.end(); }
}

test('teaching on the site', { skip: !DB && 'set TEST_DATABASE_URL to a throwaway database' }, async t => {
  execFileSync(process.execPath, ['db/setup.js'], { cwd: root, env, stdio: 'ignore' });
  const server = spawn(process.execPath, ['server/index.js'], { cwd: root, env, stdio: process.env.TEST_VERBOSE ? 'inherit' : 'ignore' });
  t.after(() => server.kill());
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* starting */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }

  const admin = (await call('POST', '/api/auth/signin', { body: { email: adminEmail, password: adminPassword } })).cookie;
  assert.ok(admin, 'admin signs in');

  await t.test('anyone with a confirmed email starts teaching, within limits', async () => {
    const stamp = Date.now(), at = bookId => `/api/books/${encodeURIComponent(bookId)}`;
    const join = async name => { const made = await call('POST', '/api/auth/signup', { body: { name, email: `${name}-${stamp}@example.test`, password: 'some-password-1' } }); return { cookie: made.cookie, id: made.data.user.id }; };
    const [huda, omar] = [await join('huda'), await join('omar')];
    const start = (who, agree = true) => call('POST', '/api/instructor/start', { cookie: who.cookie, body: { agree } });
    assert.equal((await call('POST', '/api/instructor/start', { body: { agree: true } })).status, 401);
    assert.equal((await start(huda, false)).status, 400, 'the terms first');
    const unconfirmed = await start(huda);
    assert.equal(unconfirmed.status, 403);
    assert.equal(unconfirmed.data.needsEmail, true);
    assert.equal((await call('POST', '/api/books', { cookie: huda.cookie, body: { title: 'Too early' } })).status, 403);
    await inDatabase(db => db.query('UPDATE users SET email_verified_at=NOW() WHERE id = ANY($1::uuid[])', [[huda.id, omar.id]]));
    assert.equal((await start(huda)).data.user.role, 'instructor');
    assert.equal((await start(omar)).status, 200);
    assert.equal((await call('GET', '/api/auth/me', { cookie: huda.cookie })).data.user.role, 'instructor');

    // about them: in new drafts, and in drafts that said nothing
    const made = await call('POST', '/api/books', { cookie: huda.cookie, body: { id: 'my-own-id', title: 'كتاب هدى', language: 'ar', outline: 'opening', status: 'published' } });
    assert.equal(made.status, 201);
    assert.notEqual(made.data.id, 'my-own-id');
    assert.ok(made.data.lessonId);
    assert.equal((await call('PUT', '/api/instructor/profile', { cookie: huda.cookie, body: { photo: 'https://evil.test/x.png' } })).status, 400);
    assert.equal((await call('PUT', '/api/instructor/profile', { cookie: huda.cookie, body: { title: 'WFM', bio: 'I teach in Irbid.' } })).data.bio, 'I teach in Irbid.');
    const mine = async () => (await call('GET', '/api/books?includeDrafts=1', { cookie: huda.cookie })).data.find(b => b.id === made.data.id);
    let book = await mine();
    assert.deepEqual([book.language, book.status, book.authorBio, book.chapterList.length], ['ar', 'draft', 'I teach in Irbid.', 4]);

    // a PGN as a new chapter of their book, never of someone else's
    const pgn = '[Event "One"]\n\n1. e4 e5 {Hello [%cal Ge2e4]} 2. Nf3 *';
    assert.equal((await call('POST', '/api/books/import-pgn', { cookie: omar.cookie, body: { pgn, bookId: made.data.id } })).status, 403);
    const added = await call('POST', '/api/books/import-pgn', { cookie: huda.cookie, body: { pgn, bookId: made.data.id, title: 'From my file' } });
    assert.equal(added.status, 201);
    book = await mine();
    assert.equal(book.chapterList.at(-1).title, 'From my file');
    assert.equal(book.chapterList.at(-1).lessons[0].content[0].moves[1].arrows.length, 1, 'the arrow came along');
    const own = await call('POST', '/api/books/import-pgn', { cookie: huda.cookie, body: { pgn, title: 'A whole book' } });
    assert.equal(own.status, 201);
    assert.equal((await call('POST', '/api/books/import', { cookie: omar.cookie, body: { text: 'nonsense' } })).status, 400, 'the template importer is open too');

    // a published book gets no translation past the review
    await inDatabase(db => db.query("UPDATE books SET status='published' WHERE id=$1", [own.data.id]));
    const template = (await import('../src/import/template.js')).EXAMPLE_TEXT;
    const sneaky = await call('POST', `${at(own.data.id)}/edition/import`, { cookie: huda.cookie, body: { text: template, language: 'ar' } });
    assert.equal(sneaky.status, 409);

    // ten drafts
    await inDatabase(db => db.query("INSERT INTO books(id,title,author,description,category,price,cover,status,created_by) SELECT 'fill-'||g||$2,'Draft','','','Openings',0,'cover-new','draft',$1 FROM generate_series(1,9) g", [huda.id, String(stamp)]));
    assert.equal((await call('POST', '/api/books', { cookie: huda.cookie, body: { title: 'Eleventh' } })).status, 409);
    assert.equal((await call('POST', '/api/books/import-pgn', { cookie: huda.cookie, body: { pgn } })).status, 409);
    assert.equal((await call('POST', '/api/books', { cookie: admin, body: { title: 'The store has no limit' } })).status, 201);

    // files: counted, and refused when the space is used
    const upload = async who => { const form = new FormData(); form.append('media', new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')], { type: 'image/png' }), 'a.png'); return (await fetch(`${base}/api/media`, { method: 'POST', headers: { cookie: who.cookie }, body: form })).status; };
    assert.equal(await upload(omar), 201);
    await inDatabase(db => db.query("INSERT INTO media_files(name,user_id,bytes) VALUES($2,$1,524288000)", [omar.id, `big-${stamp}`]));
    assert.equal(await upload(omar), 413);

    // the admin takes the role away: they cannot take it back, until the admin gives it back
    await call('PATCH', `/api/admin/users/${omar.id}`, { cookie: admin, body: { role: 'student' } });
    assert.equal((await start(omar)).status, 403);
    await call('PATCH', `/api/admin/users/${omar.id}`, { cookie: admin, body: { role: 'instructor' } });
    assert.equal((await start(omar)).status, 200);
    assert.equal((await call('GET', '/api/instructor/profile', { cookie: admin })).status, 403);
  });

  const at = (bookId, rest = '') => `/api/books/${encodeURIComponent(bookId)}${rest}`;
  const join = async name => { const made = await call('POST', '/api/auth/signup', { body: { name, email: `${name}-${Date.now()}@example.test`, password: 'some-password-1' } }); return { cookie: made.cookie, id: made.data.user.id, email: made.data.user.email, name }; };
  const teacher = async name => { const who = await join(name); await inDatabase(db => db.query('UPDATE users SET email_verified_at=NOW() WHERE id=$1', [who.id])); await call('POST', '/api/instructor/start', { cookie: who.cookie, body: { agree: true } }); return who; };
  const books = async cookie => (await call('GET', '/api/books?includeDrafts=1', { cookie })).data;
  const find = async (cookie, id) => (await books(cookie)).find(b => b.id === id);
  const lessonBody = (title, text) => ({ title, pages: [{ title: 'One', blocks: [{ id: `step-${title}`, type: 'text', title, text }] }] });
  let coach, live;

  await t.test('a published book changes through a private copy, and progress survives', async () => {
    coach = await teacher('rana');
    const stranger = await teacher('zaid');
    const student = await join('lina');
    live = (await call('POST', '/api/books', { cookie: coach.cookie, body: { title: 'Rook endings' } })).data.id;
    const ids = [];
    for (const title of ['One', 'Two', 'Three']) ids.push((await call('POST', at(live, '/lessons'), { cookie: coach.cookie, body: { ...lessonBody(title, `Text ${title}`), chapterTitle: 'Basics' } })).data.id);
    assert.equal((await call('POST', at(live, '/copy'), { cookie: coach.cookie, body: {} })).status, 409, 'a draft is edited itself');
    assert.equal((await call('PATCH', at(live), { cookie: admin, body: { status: 'published' } })).status, 200);

    // the student studies two lessons
    assert.ok((await call('POST', at(live, '/enroll'), { cookie: student.cookie, body: {} })).status < 300);
    await inDatabase(async db => { for (const id of ids.slice(0, 2)) await db.query("INSERT INTO lesson_progress(user_id,book_id,lesson_id,page_id,completed_at) SELECT $1,$2,$3,p.id,NOW() FROM lesson_pages p WHERE p.lesson_id=$3", [student.id, live, id]); });

    // nothing of the live book can be changed directly any more
    const before = await find(coach.cookie, live);
    for (const [method, rest, body] of [['PATCH', '', { title: 'X' }], ['POST', '/chapters', { title: 'X' }], ['POST', '/lessons', lessonBody('X', 'x')], ['DELETE', `/lessons/${ids[0]}`], ['PATCH', `/lessons/${ids[0]}`, lessonBody('X', 'x')], ['DELETE', `/chapters/${before.chapterList[0].id}`], ['PATCH', '/chapters/order', { ids: [] }]])
      assert.equal((await call(method, at(live, rest), { cookie: coach.cookie, body })).status, 409, `${method} ${rest}`);
    assert.equal((await call('POST', '/api/books/import-pgn', { cookie: coach.cookie, body: { pgn: '1. e4 *', bookId: live } })).status, 409);

    // the copy: one for each book, seen by its instructor only
    assert.equal((await call('POST', at(live, '/copy'), { cookie: stranger.cookie, body: {} })).status, 403);
    const copy = (await call('POST', at(live, '/copy'), { cookie: coach.cookie, body: {} })).data.id;
    assert.equal((await call('POST', at(live, '/copy'), { cookie: coach.cookie, body: {} })).data.id, copy, 'the same copy again');
    for (const cookie of [stranger.cookie, student.cookie, admin, '']) assert.equal(await find(cookie, copy), undefined);
    assert.equal((await call('GET', at(copy, '/changes'), { cookie: stranger.cookie })).status, 403);
    let mine = await find(coach.cookie, copy);
    assert.equal(mine.draftOf, live);
    assert.equal((await call('GET', at(copy, '/changes'), { cookie: coach.cookie })).data.any, false, 'a fresh copy changes nothing');
    for (const body of [{ review: true }, { status: 'published' }, { feePaid: true }]) assert.notEqual((await call('PATCH', at(copy), { cookie: admin, body })).status, 200);
    assert.equal((await call('POST', '/api/instructor/promos', { cookie: coach.cookie, body: { code: 'COPY50', type: 'percent', value: 50, bookId: copy } })).status, 403);

    // change one lesson, delete one the student finished, add one, move one, and a new title and price
    const [one, two, three] = mine.chapterList[0].lessons;
    const edit = lesson => ({ title: lesson.title, pages: lesson.pages });
    const changed = edit(one); changed.pages[0].blocks[0].text = 'A better text';
    assert.equal((await call('PATCH', at(copy, `/lessons/${one.id}`), { cookie: coach.cookie, body: changed })).status, 200);
    assert.equal((await call('DELETE', at(copy, `/lessons/${two.id}`), { cookie: coach.cookie })).status, 200);
    const extra = (await call('POST', at(copy, '/lessons'), { cookie: coach.cookie, body: { title: 'Four', pages: [], chapterId: mine.chapterList[0].id } })).data.id;
    assert.equal((await call('PATCH', at(copy, `/chapters/${mine.chapterList[0].id}/lessons/order`), { cookie: coach.cookie, body: { ids: [three.id, one.id, extra] } })).status, 200);
    assert.equal((await call('PATCH', at(copy), { cookie: coach.cookie, body: { title: 'Rook endings, second edition', price: 12, description: 'New words' } })).status, 200);
    const changes = (await call('GET', at(copy, '/changes'), { cookie: coach.cookie })).data;
    assert.deepEqual([changes.changed, changes.removed, changes.added].map(rows => rows.map(r => r.title)), [['One'], ['Two'], ['Four']]);
    assert.deepEqual([changes.order, changes.started, changes.pending.price, changes.details], [true, 1, 12, ['Description']]);
    assert.equal((await find(student.cookie, live)).lessons[0].pages[0].blocks[0].text, 'Text One', 'students still read the old text');

    const update = body => call('POST', at(copy, '/update'), { cookie: coach.cookie, body: body || {} });
    assert.equal((await update()).status, 409, 'an empty lesson');
    await call('PATCH', at(copy, `/lessons/${extra}`), { cookie: coach.cookie, body: lessonBody('Four', 'Hello') });
    assert.match((await update()).data.error, /WhatsApp/);
    await call('PUT', '/api/instructor/sales', { cookie: coach.cookie, body: { whatsapp: '+962791234567' } });
    // an admin changed the live book meanwhile
    await call('PATCH', at(live), { cookie: admin, body: { level: 'Advanced' } });
    assert.equal((await update()).data.moved, true);
    assert.deepEqual((await update({ force: true })).data, { id: live, changed: true, pending: true });

    const after = await find(student.cookie, live);
    assert.deepEqual(after.lessons.map(l => l.id), [ids[2], ids[0], extra], 'the same lessons, in the new order');
    assert.equal(after.lessons[1].pages[0].blocks[0].text, 'A better text');
    assert.equal(after.lessons[1].pages[0].id, before.lessons[0].pages[0].id);
    assert.deepEqual([after.title, after.price, after.description], ['Rook endings', 0, 'New words'], 'the title and price wait');
    assert.equal(after.pendingChange, undefined, 'students do not see what waits');
    assert.equal(await find(coach.cookie, copy), undefined, 'the copy is used up');
    await inDatabase(async db => {
      const { rows } = await db.query('SELECT lesson_id,page_id FROM lesson_progress WHERE user_id=$1 AND completed_at IS NOT NULL', [student.id]);
      assert.deepEqual(rows.map(r => r.lesson_id), [ids[0]]);
      assert.ok(rows[0].page_id, 'still on the same page');
    });

    // the title and price: an admin decides, and a price needs the fee
    const pending = (who, approve) => call('POST', at(live, '/pending'), { cookie: who, body: { approve } });
    assert.equal((await find(admin, live)).pendingChange.price, 12);
    assert.equal((await pending(coach.cookie, true)).status, 403);
    assert.equal((await pending(stranger.cookie, false)).status, 403);
    assert.match((await pending(admin, true)).data.error, /fee/);
    await call('PATCH', at(live), { cookie: admin, body: { feePaid: true } });
    assert.equal((await pending(admin, true)).status, 200);
    const sold = await find(coach.cookie, live);
    assert.deepEqual([sold.title, sold.price, sold.pendingChange], ['Rook endings, second edition', 12, null]);
    assert.equal((await pending(admin, true)).status, 404);

    // back to the version before, deleted lesson included, through the same copy
    const versions = (await call('GET', at(live, '/versions'), { cookie: coach.cookie })).data;
    assert.deepEqual(versions.map(v => v.lessons), [3]);
    assert.equal((await call('GET', at(live, '/versions'), { cookie: stranger.cookie })).status, 403);
    const again = (await call('POST', at(live, '/copy'), { cookie: coach.cookie, body: { versionId: versions[0].id } })).data.id;
    assert.deepEqual((await find(coach.cookie, again)).lessons.map(l => l.title), ['One', 'Two', 'Three']);
    assert.equal((await call('POST', at(again, '/update'), { cookie: coach.cookie, body: {} })).status, 200);
    const restored = await find(coach.cookie, live);
    assert.deepEqual(restored.lessons.map(l => l.id), ids);
    assert.equal(restored.title, 'Rook endings, second edition', 'the title is not part of a version');
    for (let i = 0; i < 6; i++) {
      const id = (await call('POST', at(live, '/copy'), { cookie: coach.cookie, body: {} })).data.id;
      await call('PATCH', at(id), { cookie: coach.cookie, body: { description: `Round ${i}` } });
      assert.equal((await call('POST', at(id, '/update'), { cookie: coach.cookie, body: {} })).status, 200);
    }
    assert.equal((await call('GET', at(live, '/versions'), { cookie: coach.cookie })).data.length, 5);

    // throwing the copy away leaves the book alone
    const last = (await call('POST', at(live, '/copy'), { cookie: coach.cookie, body: {} })).data.id;
    assert.equal((await call('DELETE', at(last), { cookie: coach.cookie })).status, 200);
    assert.equal((await find(coach.cookie, live)).lessons.length, 3);
  });
});
