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
const port = 3400 + Math.floor(Math.random() * 400);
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
});
