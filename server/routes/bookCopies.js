/**
 * Changing a published book safely. Its instructor edits a private copy (server/lib/bookCopy.js) and updates
 * the live book from it, at once; a new title or price waits for an admin. The last versions can be taken back.
 */
import { pool } from '../../db/pool.js';
import { send, body, NOT_HANDLED } from '../lib/http.js';
import { requireBookManager } from '../lib/auth.js';
import { liveMoved, makeCopy, readContent, writeLive } from '../lib/bookCopy.js';
import { emailAdminsBookUpdate } from '../lib/instructors.js';
import { emailAboutBook } from '../lib/instructorSaleList.js';
import { FEE_ERROR, feeMissing } from '../lib/instructorSales.js';
import { syncFreePuzzles } from './authoring.js';
import { bookChanges } from '../../src/courses/bookChanges.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BOOK = 'id,title,price::float AS price,list_price::float AS was,status,draft_of,draft_base,edition_group,pending_change,created_by';

/** An answer that is not a success, thrown so a transaction is rolled back. */
class Refused extends Error { constructor(status, message, more = {}) { super(message); this.status = status; this.more = more; } }

async function transaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(); }
}

const readBook = async (db, id, lock = '') => (await db.query(`SELECT ${BOOK} FROM books WHERE id=$1 ${lock}`, [id])).rows[0];

/** The new title and price of the copy, when they differ from the live book's: { title?, price?, was? } or null. */
function newTitleOrPrice(live, copy) {
  const change = {};
  if (copy.title !== live.title) change.title = copy.title;
  if (copy.price !== live.price || copy.was !== live.was) Object.assign(change, { price: copy.price, was: copy.was });
  return Object.keys(change).length ? change : null;
}

/** The live book and its copy, with what an update would do. */
async function compare(db, copyId, lock = false) {
  const copy = await readBook(db, copyId);
  if (!copy?.draft_of) throw new Refused(404, 'There is no private copy of this book.');
  const live = await readBook(db, copy.draft_of, lock ? 'FOR UPDATE' : '');
  const [before, after] = [await readContent(db, live.id), await readContent(db, copy.id, { asLive: true })];
  const changes = bookChanges(before, after);
  const { rows: [row] } = await db.query('SELECT COUNT(DISTINCT user_id)::int AS n FROM lesson_progress WHERE lesson_id = ANY($1::uuid[])', [changes.removed.map(l => l.id)]);
  return { copy, live, before, after, changes, pending: newTitleOrPrice(live, copy), started: row.n, moved: liveMoved(copy, before) };
}

const isEmpty = lesson => !(lesson.pages.length ? lesson.pages.some(page => page.blocks.length) : lesson.content.length) && !lesson.body.trim() && !lesson.pgn.trim();

async function update(req, res, user, copyId) {
  const { force } = await body(req);
  const done = await transaction(async client => {
    const { copy, live, before, after, changes, pending, moved } = await compare(client, copyId, true);
    const lessons = after.chapters.flatMap(c => c.lessons);
    if (!lessons.length || lessons.some(isEmpty)) throw new Refused(409, 'A student would meet an empty lesson. Finish it or delete it first.');
    if (moved && force !== true) throw new Refused(409, 'The published book was changed after you started this copy.', { moved: true });
    if (pending?.price > 0 && !(await client.query('SELECT 1 FROM users WHERE id=$1 AND whatsapp IS NOT NULL', [live.created_by])).rowCount)
      throw new Refused(409, 'Add your WhatsApp number first, so students can buy the book from you.');
    await client.query('DELETE FROM books WHERE id=$1', [copy.id]);
    if (changes.any) await writeLive(client, live.id, before, after);
    // what the language editions share, and the same free puzzles in each
    await client.query(
      'UPDATE books o SET level=b.level,category=b.category,categories=b.categories,expected_hours=b.expected_hours,cover_image=b.cover_image,cover_media_type=b.cover_media_type,practice=b.practice,updated_at=NOW() FROM books b WHERE b.id=$1 AND b.edition_group IS NOT NULL AND o.edition_group=b.edition_group AND o.id<>b.id', [live.id]);
    await syncFreePuzzles(client, live.id);
    await client.query('UPDATE books SET pending_change=$2::jsonb WHERE id=$1', [live.id, pending && JSON.stringify({ ...pending, at: new Date().toISOString() })]);
    return { id: live.id, title: live.title, changes, pending };
  });
  if (done.changes.any || done.pending) emailAdminsBookUpdate(pool, { ...done, instructor: user.name });
  return send(res, 200, { id: done.id, changed: done.changes.any, pending: Boolean(done.pending) });
}

/** A new title or price: an admin accepts it or not. The instructor may take it back. */
async function decide(req, res, user, id) {
  const { approve } = await body(req);
  if (typeof approve !== 'boolean') throw new Refused(400, 'Accept the change or refuse it.');
  if (approve && user.role !== 'admin') throw new Refused(403, 'An admin accepts a new title or price.');
  const book = await transaction(async client => {
    const live = await readBook(client, id, 'FOR UPDATE');
    const change = live?.pending_change;
    if (!change) throw new Refused(404, 'Nothing is waiting for this book.');
    if (approve) {
      const price = 'price' in change;
      if (price && await feeMissing(client, id, { price: change.price, status: live.status })) throw new Refused(409, FEE_ERROR);
      await client.query('UPDATE books SET title=$2,updated_at=NOW() WHERE id=$1', [id, change.title ?? live.title]);
      // one price for the book in every language
      if (price) await client.query('UPDATE books SET price=$2,list_price=$3,updated_at=NOW() WHERE id=$1 OR (edition_group IS NOT NULL AND edition_group=$4)', [id, change.price, change.was, live.edition_group]);
    }
    await client.query('UPDATE books SET pending_change=NULL WHERE id=$1', [id]);
    return { ...live, title: (approve && change.title) || live.title };
  });
  if (user.role === 'admin') {
    const { rows: [author] } = await pool.query("SELECT u.email,u.display_name AS name,b.language FROM books b JOIN users u ON u.id=b.created_by AND u.role='instructor' WHERE b.id=$1", [id]);
    if (author) emailAboutBook(approve ? 'changeAccepted' : 'changeRefused', { to: author.email, name: author.name, title: book.title, language: author.language, path: '/studio' });
  }
  return send(res, 200, { ok: true });
}

export async function handleBookCopyRoute(req, res, url) {
  const match = url.pathname.match(/^\/api\/books\/([^/]+)\/(copy|changes|update|versions|pending)$/);
  if (!match) return NOT_HANDLED;
  const [, id, action] = match;
  const wanted = { copy: 'POST', changes: 'GET', update: 'POST', versions: 'GET', pending: 'POST' }[action];
  if (req.method !== wanted) return NOT_HANDLED;
  const user = await requireBookManager(req, res, id);
  if (!user) return;
  try {
    if (action === 'copy') {
      const { versionId, lessonId } = await body(req);
      if (versionId !== undefined && !UUID.test(versionId)) throw new Refused(404, 'This version is no longer kept.');
      if (user.role === 'admin') throw new Refused(409, 'Admins change a published book directly.');
      const copyId = await transaction(async client => {
        const live = await readBook(client, id, 'FOR UPDATE');
        if (live.draft_of || live.status !== 'published') throw new Refused(409, 'Only a published book has a private copy.');
        const { rows: [copy] } = await client.query('SELECT id FROM books WHERE draft_of=$1', [id]);
        if (copy && !versionId) return copy.id;
        const { rows: [version] } = versionId ? await client.query('SELECT content FROM book_versions WHERE id=$1 AND book_id=$2', [versionId, id]) : { rows: [] };
        if (versionId && !version) throw new Refused(404, 'This version is no longer kept.');
        return makeCopy(client, id, version?.content);
      });
      // the same lesson in the copy, to open it there
      const { rows: [same] } = UUID.test(lessonId) ? await pool.query('SELECT l.id FROM lessons l JOIN chapters c ON c.id=l.chapter_id WHERE c.book_id=$1 AND l.source_id=$2', [copyId, lessonId]) : { rows: [] };
      return send(res, 201, { id: copyId, ...(same ? { lessonId: same.id } : {}) });
    }
    if (action === 'changes') {
      const { live, changes, pending, started, moved } = await compare(pool, id);
      return send(res, 200, { ...changes, pending, was: { title: live.title, price: live.price }, started, moved });
    }
    if (action === 'versions') return send(res, 200, (await pool.query('SELECT id,lessons,created_at AS "createdAt" FROM book_versions WHERE book_id=$1 ORDER BY created_at DESC', [id])).rows);
    if (action === 'update') return await update(req, res, user, id);
    return await decide(req, res, user, id);
  } catch (error) {
    if (error instanceof Refused) return send(res, error.status, { error: error.message, ...error.more });
    throw error;
  }
}
