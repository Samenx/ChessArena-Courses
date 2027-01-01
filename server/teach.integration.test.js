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
    assert.equal((await call('POST', '/api/books/import', { cookie: omar.cookie, body: { text: 'nonsense' } })).status, 403, 'the template importer is for admins');

    // a published book gets no translation past the review
    await inDatabase(db => db.query("UPDATE books SET status='published' WHERE id=$1", [own.data.id]));
    const template = (await import('../src/import/template.js')).EXAMPLE_TEXT;
    const sneaky = await call('POST', `${at(own.data.id)}/edition/import`, { cookie: huda.cookie, body: { text: template, language: 'ar' } });
    assert.equal(sneaky.status, 403);

    // ten drafts
    await inDatabase(db => db.query("INSERT INTO books(id,title,author,description,category,price,cover,status,created_by) SELECT 'fill-'||g||$2,'Draft','','','Openings',0,'cover-new','draft',$1 FROM generate_series(1,9) g", [huda.id, String(stamp)]));
    assert.equal((await call('POST', '/api/books', { cookie: huda.cookie, body: { title: 'Eleventh' } })).status, 409);
    assert.equal((await call('POST', '/api/books/import-pgn', { cookie: huda.cookie, body: { pgn } })).status, 409);
    assert.equal((await call('POST', '/api/books', { cookie: admin, body: { title: 'The store has no limit' } })).status, 201);

    // files: counted, and refused when the space is used
    const upload = async who => { const form = new FormData(); form.append('media', new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')], { type: 'image/png' }), 'a.png'); return (await fetch(`${base}/api/media`, { method: 'POST', headers: { cookie: who.cookie }, body: form })).status; };
    assert.equal(await upload(omar), 201);
    const film = new FormData(); film.append('media', new Blob([Buffer.from('000000186674797069736f6d', 'hex')], { type: 'video/mp4' }), 'a.mp4');
    const refused = await fetch(`${base}/api/media`, { method: 'POST', headers: { cookie: omar.cookie }, body: film });
    assert.equal(refused.status, 400);
    assert.match((await refused.json()).error, /YouTube/);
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

  await t.test('a class: join with a link, get the books, do homework, and the coach sees it', async () => {
    const other = await teacher('sami'), nour = await join('nour'), adam = await join('adam');
    const as = (who, method, url, body) => call(method, url, { cookie: who?.cookie, body });
    await inDatabase(db => db.query("UPDATE users SET whatsapp='962790000001' WHERE id=$1", [coach.id]));
    const free = (await as(coach, 'POST', '/api/books', { title: 'Free forks' })).data.id;
    const quiz = { title: 'Forks', pages: [{ title: 'One', blocks: [{ id: 'fork-1', type: 'quiz', title: '', explanation: 'Which piece forks?', options: [{ id: 'a', text: 'Knight' }, { id: 'b', text: 'None' }], correct: ['a'] }] }] };
    const lesson = (await as(coach, 'POST', at(free, '/lessons'), { ...quiz, chapterTitle: 'A' })).data.id;
    const draft = (await as(coach, 'POST', '/api/books', { title: 'Not ready' })).data.id;
    assert.equal((await call('PATCH', at(free), { cookie: admin, body: { status: 'published' } })).status, 200);
    const paid = live, paidLesson = (await find(coach.cookie, live)).lessons[0].id;

    // making one: instructors only, each sees their own
    assert.equal((await call('GET', '/api/classes')).status, 401);
    assert.equal((await as(nour, 'POST', '/api/classes', { name: 'X' })).status, 403);
    assert.equal((await as(coach, 'POST', '/api/classes', { name: ' ' })).status, 400);
    const room = (await as(coach, 'POST', '/api/classes', { name: 'Sunday group' })).data;
    const on = (rest = '') => `/api/classes/${room.id}${rest}`;
    for (const [method, rest, body] of [['GET', ''], ['PATCH', '', { name: 'Mine' }], ['DELETE', ''], ['POST', '/code', {}], ['POST', '/books', { bookId: free }], ['DELETE', `/members/${nour.id}`]]) assert.equal((await as(other, method, on(rest), body)).status, 404, `${method} ${rest}`);
    assert.deepEqual((await as(other, 'GET', '/api/classes')).data, []);

    // books: published ones by this instructor
    for (const bookId of [draft, 'missing', undefined]) assert.equal((await as(coach, 'POST', on('/books'), { bookId })).status, 403);
    const theirs = (await as(other, 'POST', '/api/classes', { name: 'Other' })).data;
    assert.equal((await as(other, 'POST', `/api/classes/${theirs.id}/books`, { bookId: free })).status, 403);
    for (const bookId of [free, paid]) assert.equal((await as(coach, 'POST', on('/books'), { bookId })).status, 201);

    // joining: what the link says, then the free book at once and never the paid one
    const link = `/api/join/${room.code}`;
    assert.deepEqual((await call('GET', link)).data, { name: 'Sunday group', teacher: 'rana', member: false, own: false });
    assert.equal((await call('GET', '/api/join/ABCDEFGH')).status, 404);
    assert.equal((await call('POST', link, { body: {} })).status, 401);
    assert.equal((await as(coach, 'POST', link, {})).status, 409);
    for (const who of [nour, adam, nour]) assert.equal((await as(who, 'POST', link, {})).data.member, true);
    const has = (who, bookId) => inDatabase(async db => (await db.query('SELECT 1 FROM course_enrollments WHERE user_id=$1 AND book_id=$2 UNION ALL SELECT 1 FROM purchases WHERE user_id=$1 AND book_id=$2', [who.id, bookId])).rowCount > 0);
    assert.deepEqual([await has(nour, free), await has(nour, paid)], [true, false]);

    // giving the paid book: to everyone without it, once, and written down as sales
    assert.equal((await as(coach, 'POST', on(`/books/${encodeURIComponent(paid)}/give`), {})).status, 400);
    assert.equal((await as(coach, 'POST', on(`/books/${encodeURIComponent(paid)}/give`), { paid: true })).data.given, 2);
    assert.equal((await as(coach, 'POST', on(`/books/${encodeURIComponent(paid)}/give`), { paid: true })).data.given, 0);
    assert.deepEqual([await has(nour, paid), await has(adam, paid)], [true, true]);
    const sales = (await as(coach, 'GET', '/api/instructor/sales')).data;
    assert.deepEqual(sales.sold.filter(row => row.title.startsWith('Rook')).map(row => row.price), [12, 12]);

    // homework, and what each student did
    const day = offset => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
    assert.equal((await as(coach, 'POST', on('/homework'), { lessonId: lesson, due: '2020-01-01' })).status, 400);
    const foreign = (await as(other, 'POST', '/api/books', { title: 'Foreign' })).data.id;
    const foreignLesson = (await as(other, 'POST', at(foreign, '/lessons'), { ...lessonBody('F', 'f'), chapterTitle: 'A' })).data.id;
    assert.equal((await as(coach, 'POST', on('/homework'), { lessonId: foreignLesson, due: day(3) })).status, 400);
    for (const id of [lesson, paidLesson]) assert.equal((await as(coach, 'POST', on('/homework'), { lessonId: id, due: day(3) })).status, 201);
    await as(coach, 'POST', on('/homework'), { lessonId: lesson, due: day(5) });
    const mine = (await as(nour, 'GET', '/api/homework')).data;
    assert.deepEqual(mine.homework.map(h => [h.lessonId, h.due, h.state, h.hasBook]), [[paidLesson, day(3), 'open', true], [lesson, day(5), 'open', true]]);
    assert.deepEqual(mine.classes.map(c => [c.name, c.teacher]), [['Sunday group', 'rana']]);
    assert.equal((await as(nour, 'PUT', `/api/progress/${encodeURIComponent(free)}`, { lessonId: lesson, lessonIndex: 0, pageIndex: 0, completed: true })).status, 200);
    for (let i = 0; i < 2; i++) await as(adam, 'POST', '/api/events', { name: 'exercise_wrong', bookId: free, lessonId: lesson, stepId: 'fork-1' });
    await inDatabase(db => db.query("UPDATE class_homework SET due_on=CURRENT_DATE-3 WHERE lesson_id=$1", [lesson]));
    const page = (await as(coach, 'GET', on())).data;
    const work = page.homework.find(h => h.lessonId === lesson).id;
    assert.deepEqual(page.members.map(m => [m.name, m.done, m.homework[work]]), [['adam', 0, 'late'], ['nour', 1, 'doneLate']]);
    assert.deepEqual(page.stuck.map(s => [s.lessonId, s.question, s.times, s.students]), [[lesson, 'Which piece forks?', 2, 1]]);
    for (const answer of [page, mine, sales]) assert.doesNotMatch(JSON.stringify(answer), /@example\.test/, 'names only');

    // a new link closes the old one; leaving hides the student and keeps their books
    const code = (await as(coach, 'POST', on('/code'), {})).data.code;
    assert.notEqual(code, room.code);
    assert.equal((await call('GET', link)).status, 404);
    assert.equal((await as(nour, 'DELETE', on('/me'))).status, 200);
    assert.deepEqual((await as(nour, 'GET', '/api/homework')).data, { classes: [], homework: [] });
    assert.deepEqual((await as(coach, 'GET', on())).data.members.map(m => m.name), ['adam']);
    assert.equal(await has(nour, paid), true);
    assert.deepEqual((await as(coach, 'DELETE', on(`/members/${adam.id}`))).data.members, []);
    assert.equal((await as(coach, 'DELETE', on(`/books/${encodeURIComponent(free)}`))).data.homework.length, 1);
    assert.equal((await as(coach, 'DELETE', on())).status, 200);
    assert.deepEqual((await as(coach, 'GET', '/api/classes')).data, []);
  });

  await t.test('an instructor’s page, numbers, answers to reviews, and the verified mark', async () => {
    const as = (who, method, url, body) => call(method, url, { cookie: who?.cookie, body });
    // eight sign-ups an hour is the limit, so these two copy an account's password and sign in
    const member = async (name, role) => {
      const email = `${name}-${Date.now()}@example.test`;
      const id = await inDatabase(async db => (await db.query('INSERT INTO users(email,display_name,password_salt,password_hash,role,email_verified_at) SELECT $1,$2,password_salt,password_hash,$3,NOW() FROM users WHERE id=$4 RETURNING id', [email, name, role, coach.id])).rows[0].id);
      return { id, name, cookie: (await call('POST', '/api/auth/signin', { body: { email, password: 'some-password-1' } })).cookie };
    };
    const maya = await member('maya', 'instructor'), reader = await member('dana', 'student');
    const profile = async body => as(maya, body ? 'PUT' : 'GET', '/api/instructor/profile', body);
    const first = (await profile()).data;
    assert.match(first.handle, /^maya/);
    assert.deepEqual([first.verified, first.live], [false, false]);
    const page = handle => call('GET', `/api/instructors/${handle}`);
    assert.equal((await page(first.handle)).status, 404, 'no page before an admin has published a book');
    const id = (await as(maya, 'POST', '/api/books', { title: 'Pins' })).data.id;
    const lesson = (await as(maya, 'POST', at(id, '/lessons'), { ...lessonBody('Pin', 'A pin'), chapterTitle: 'A' })).data.id;
    await call('PATCH', at(id), { cookie: admin, body: { status: 'published' } });
    const rana = (await call('GET', '/api/instructor/profile', { cookie: coach.cookie })).data.handle;
    assert.equal((await profile({ title: 'WIM', bio: 'Pins all day', handle: rana })).status, 409, 'taken');
    assert.equal((await profile({ title: 'WIM', bio: 'Pins all day', handle: 'no/way' })).status, 400);
    assert.equal((await profile({ title: 'WIM', bio: 'Pins all day', handle: `pins-${maya.id.slice(0, 6)}` })).data.live, true);
    const handle = `pins-${maya.id.slice(0, 6)}`;
    assert.deepEqual((await page(handle)).data, { handle, name: 'maya', verified: false, photo: '', title: 'WIM', bio: 'Pins all day' });
    assert.deepEqual((await find('', id)).teacher, { handle, name: 'maya', photo: '', title: 'WIM', verified: false });
    assert.equal((await find('', id)).instructor, undefined);
    assert.match(await (await fetch(`${base}/sitemap.xml`)).text(), new RegExp(`/instructors/${handle}<`));

    // the mark: admins only, and a new name loses it
    const mark = (cookie, verified) => call('PATCH', `/api/admin/instructors/${maya.id}`, { cookie, body: { verified } });
    assert.equal((await mark(maya.cookie, true)).status, 403);
    assert.equal((await mark(admin, 'yes')).status, 400);
    assert.equal((await mark(admin, true)).data.find(p => p.id === maya.id).verified, true);
    assert.equal((await page(handle)).data.verified, true);
    await as(maya, 'PUT', '/api/account/name', { name: 'maya' });
    assert.equal((await page(handle)).data.verified, true, 'the same name');
    await as(maya, 'PUT', '/api/account/name', { name: 'Someone Famous' });
    assert.equal((await page(handle)).data.verified, false);

    // numbers: their own visits do not count
    for (const who of [maya, reader, reader]) await as(who, 'POST', '/api/events', { name: 'course_view', bookId: id });
    await as(reader, 'POST', at(id, '/enroll'), {});
    await as(reader, 'PUT', `/api/progress/${encodeURIComponent(id)}`, { lessonId: lesson, lessonIndex: 0, pageIndex: 0, completed: true });
    assert.deepEqual((await as(maya, 'GET', at(id, '/numbers'))).data, { visitors: 1, tried: 0, asked: 0, students: 1, finished: 1 });
    assert.equal((await as(coach, 'GET', at(id, '/numbers'))).status, 403);
    assert.equal((await as(reader, 'GET', at(id, '/numbers'))).status, 403);

    // an answer under a review
    const review = (await as(reader, 'PUT', at(id, '/reviews'), { rating: 4, body: 'Clear' })).data;
    assert.equal('fresh' in review, false);
    const answer = (who, reply) => as(who, 'PUT', at(id, `/reviews/${review.id}/reply`), { reply });
    assert.equal((await answer(coach, 'Hi')).status, 403);
    assert.equal((await answer(reader, 'Hi')).status, 403);
    assert.equal((await answer(maya, 'x'.repeat(1001))).status, 400);
    assert.equal((await answer(maya, 'Thank you')).status, 200);
    const shown = (await call('GET', at(id, '/reviews'))).data;
    assert.deepEqual([shown.reviews[0].reply, shown.canReply], ['Thank you', false]);
    assert.equal((await as(maya, 'GET', at(id, '/reviews'))).data.canReply, true);
    await answer(maya, '');
    assert.equal((await call('GET', at(id, '/reviews'))).data.reviews[0].reply, '');

    // no longer an instructor: no page
    await call('PATCH', `/api/admin/users/${maya.id}`, { cookie: admin, body: { role: 'student' } });
    assert.equal((await page(handle)).status, 404);
  });

  await t.test('review: the admins’ list, automatic checks, notes on lessons, and how far instructors get', async () => {
    const at = (id, rest = '') => `/api/books/${encodeURIComponent(id)}${rest}`;
    const as = (who, method, url, body) => call(method, url, { cookie: who?.cookie, body });
    const text = 'A fork attacks two pieces at once, and the other player can only save one of them in a single move.';
    const body = (title, words) => ({ title, pages: [{ title: '', blocks: words ? [{ id: `r-${title}`, type: 'text', title: '', explanation: words }] : [] }] });
    const draft = async (title, lessons) => {
      const id = (await as(coach, 'POST', '/api/books', { title })).data.id, ids = [];
      for (const [name, words] of lessons) ids.push((await as(coach, 'POST', at(id, '/lessons'), { ...body(name, words), chapterTitle: 'A' })).data.id);
      return { id, ids };
    };
    const original = (await call('POST', '/api/books', { cookie: admin, body: { title: 'The original' } })).data.id;
    await call('POST', at(original, '/lessons'), { cookie: admin, body: { ...body('Forks', text), chapterTitle: 'A' } });
    const first = await draft('Sent first', [['Copied', text], ['Empty', '']]), second = await draft('Sent second', [['Mine', 'Short']]);
    for (const item of [first, second]) assert.equal((await as(coach, 'PATCH', at(item.id), { review: true })).status, 200);

    assert.equal((await call('GET', '/api/admin/book-reviews')).status, 401);
    assert.equal((await as(coach, 'GET', '/api/admin/book-reviews')).status, 403);
    const list = async () => (await call('GET', '/api/admin/book-reviews', { cookie: admin })).data;
    const rows = (await list()).filter(row => [first.id, second.id].includes(row.id));
    assert.deepEqual(rows.map(row => [row.id, row.kind]), [[first.id, 'book'], [second.id, 'book']], 'the oldest first');
    assert.deepEqual([rows[0].checks.unfinished, rows[0].checks.noDescription], [1, true]);
    assert.equal(rows[0].checks.copies.find(copy => copy.id === original)?.lessons, 1);
    assert.deepEqual(rows[1].checks.copies, []);

    // notes: admins only, on lessons of this book
    const back = (cookie, lessonNotes, reviewNote = '') => call('PATCH', at(first.id), { cookie, body: { review: false, reviewNote, lessonNotes } });
    assert.equal((await back(coach.cookie, [{ lessonId: first.ids[0], note: 'x' }])).status, 403);
    assert.equal((await back(admin, [{ lessonId: second.ids[0], note: 'x' }])).status, 400, 'a lesson of another book');
    assert.equal((await back(admin, [])).status, 400, 'nothing to change');
    assert.equal((await back(admin, [{ lessonId: first.ids[1], note: 'Write this one' }])).status, 200);
    const mine = async () => (await as(coach, 'GET', '/api/books?includeDrafts=1')).data.find(b => b.id === first.id);
    assert.deepEqual((await mine()).lessonNotes, [{ lessonId: first.ids[1], note: 'Write this one' }]);
    assert.equal((await list()).some(row => row.id === first.id), false);
    await as(coach, 'PATCH', at(first.id), { review: true });
    assert.deepEqual((await mine()).lessonNotes, [], 'sent again');
    await back(admin, [{ lessonId: first.ids[1], note: 'Again' }]);
    await call('PATCH', at(first.id), { cookie: admin, body: { status: 'published' } });
    const open = (await call('GET', '/api/books')).data.find(b => b.id === first.id);
    assert.ok(open);
    assert.equal(JSON.stringify(open).includes('Again'), false);

    const person = (await call('GET', '/api/admin/instructors', { cookie: admin })).data.find(p => p.id === coach.id);
    assert.deepEqual([person.wrote, person.sent, person.published], [true, true, true]);
  });
});
