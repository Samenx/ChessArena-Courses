/**
 * How instructors sell their books: their WhatsApp number, their own promo codes, and the two ways a
 * student gets a book from its page (the WhatsApp chat, or a code that covers the whole price).
 */
import { randomInt } from 'node:crypto';
import { pool } from '../../db/pool.js';
import { send, body, NOT_HANDLED } from '../lib/http.js';
import { currentUser, requireUser } from '../lib/auth.js';
import { userCartKey } from '../lib/cart.js';
import { CODE_ALPHABET, courseInstructor, createOrder, fulfilOrder, paymentSettings } from '../lib/orders.js';
import { findPromo, redeemPromo } from '../lib/promos.js';
import { PROMO_COLUMNS, siteCurrency, track } from '../features.js';
import { applyPromo, describePromo, normalizePromoCode, normalizePromoInput, ownerProblem, promoProblem } from '../../src/commerce/promo.js';
import { bookMessage, chatLink, normalizeSellerWhatsapp } from '../../src/commerce/whatsapp.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** An answer that is not a success, thrown so a transaction is rolled back. */
class Refused extends Error { constructor(status, message) { super(message); this.status = status; } }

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

/** A code nobody can guess: 10 characters, none of them easy to confuse. */
const randomCode = () => `BOOK-${Array.from({ length: 10 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('')}`;

async function ownBook(user, bookId) {
  if (!bookId) throw new Refused(400, 'Choose the book this code is for.');
  if ((await courseInstructor(pool, bookId))?.id !== user.id) throw new Refused(403, 'You can only make codes for your own books.');
}

// ---------------------------------------------------------------- the Studio

async function studio(req, res, url) {
  const user = await requireUser(req, res);
  if (!user) return;
  if (user.role !== 'instructor') throw new Refused(403, 'Only instructors can do this.');
  const { method } = req, { pathname } = url;

  if (pathname === '/api/instructor/sales' && ['GET', 'PUT'].includes(method)) {
    if (method === 'PUT') {
      const whatsapp = normalizeSellerWhatsapp((await body(req)).whatsapp);
      if (!whatsapp) throw new Refused(400, 'Enter the WhatsApp number with the country code, for example +962 79 123 4567.');
      await pool.query('UPDATE users SET whatsapp=$2 WHERE id=$1', [user.id, whatsapp]);
    }
    const { rows: [row] } = await pool.query('SELECT whatsapp FROM users WHERE id=$1', [user.id]);
    return send(res, 200, { whatsapp: row?.whatsapp || '', storeWhatsapp: (await paymentSettings(pool)).whatsapp });
  }

  if (pathname === '/api/instructor/promos' && method === 'GET') {
    const { rows } = await pool.query(`SELECT ${PROMO_COLUMNS} FROM promo_codes WHERE created_by=$1 ORDER BY created_at DESC`, [user.id]);
    return send(res, 200, rows);
  }
  if (pathname === '/api/instructor/promos' && method === 'POST') {
    const data = await body(req);
    // the shortcut for a student who has paid: a random code, 100%, one use
    const promo = readPromo(data.paidStudent === true ? { code: randomCode(), type: 'percent', value: 100, maxUses: 1, bookId: data.bookId } : data);
    await ownBook(user, promo.bookId);
    if ((await pool.query('SELECT 1 FROM promo_codes WHERE UPPER(code)=UPPER($1)', [promo.code])).rowCount) throw new Refused(409, `The code ${promo.code} already exists.`);
    const { rows } = await pool.query(
      `INSERT INTO promo_codes(code,discount_type,discount_value,expires_at,max_uses,active,book_id,applies_to,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,'courses',$8) RETURNING ${PROMO_COLUMNS}`,
      [promo.code, promo.type, promo.value, promo.expiresAt, promo.maxUses, promo.active, promo.bookId, user.id]);
    return send(res, 201, rows[0]);
  }
  const one = pathname.match(/^\/api\/instructor\/promos\/([^/]+)$/);
  if (one && ['PATCH', 'DELETE'].includes(method)) {
    const missing = () => new Refused(404, 'Promo code not found.');
    if (!UUID.test(one[1])) throw missing();
    if (method === 'DELETE') {
      if (!(await pool.query('DELETE FROM promo_codes WHERE id=$1 AND created_by=$2', [one[1], user.id])).rowCount) throw missing();
      return send(res, 200, { ok: true });
    }
    const promo = readPromo(await body(req));
    await ownBook(user, promo.bookId);
    if ((await pool.query('SELECT 1 FROM promo_codes WHERE UPPER(code)=UPPER($1) AND id<>$2', [promo.code, one[1]])).rowCount) throw new Refused(409, `The code ${promo.code} already exists.`);
    const { rows } = await pool.query(
      `UPDATE promo_codes SET code=$3,discount_type=$4,discount_value=$5,expires_at=$6,max_uses=$7,active=$8,book_id=$9 WHERE id=$1 AND created_by=$2 RETURNING ${PROMO_COLUMNS}`,
      [one[1], user.id, promo.code, promo.type, promo.value, promo.expiresAt, promo.maxUses, promo.active, promo.bookId]);
    if (!rows[0]) throw missing();
    return send(res, 200, rows[0]);
  }
  throw new Refused(404, 'Not found.');
}

function readPromo(input) {
  try { return normalizePromoInput({ ...input, appliesTo: 'courses' }); } catch (error) { throw new Refused(400, error.message); }
}

// ---------------------------------------------------------------- the book page

/** The published, paid instructor book on this page, with its seller. */
async function soldBook(db, id) {
  const { rows: [book] } = await db.query(
    `SELECT b.id,b.title,b.price::float AS price,b.edition_group FROM books b
     WHERE b.id=$1 AND b.status='published' AND b.price>0 AND EXISTS(SELECT 1 FROM chapters c JOIN lessons l ON l.chapter_id=c.id WHERE c.book_id=b.id)`, [id]);
  const seller = book && await courseInstructor(db, id);
  if (!seller) throw new Refused(404, 'This book is not sold by an instructor.');
  const { rows: [contact] } = await db.query('SELECT whatsapp FROM users WHERE id=$1', [seller.id]);
  return { ...book, seller: seller.id, whatsapp: contact?.whatsapp || '' };
}

/**
 * What a code does for this student on this book. Only a code tied to this very book counts, made by its
 * instructor or by an admin: a general store code never takes money off an instructor's price.
 */
async function quote(db, book, user, typed, lock = false) {
  let code;
  try { code = normalizePromoCode(typed); } catch (error) { throw new Refused(400, error.message); }
  const promo = await findPromo(db, code, lock);
  const used = Boolean(promo) && (await db.query('SELECT 1 FROM promo_redemptions WHERE promo_id=$1 AND user_id=$2', [promo.id, user.id])).rowCount > 0;
  // a student already counted keeps the discount while they arrange the payment
  const problem = promoProblem(used ? { ...promo, maxUses: null } : promo) || ownerProblem(promo, user.id);
  if (problem) throw new Refused(409, problem);
  const tied = promo.bookId && (await db.query(
    'SELECT 1 FROM books WHERE id=$1 AND (id=$2 OR (edition_group IS NOT NULL AND edition_group=$3))', [promo.bookId, book.id, book.edition_group])).rowCount;
  if (!tied || (promo.createdBy && promo.createdBy !== book.seller)) throw new Refused(409, 'This promo code does not work on this book.');
  const price = applyPromo(book.price, promo);
  if (used && price.total === 0) throw new Refused(409, 'You have already used this promo code.');
  return { promo, used, price };
}

const OWNED = `SELECT 1 FROM books f WHERE (f.id=$1 OR (f.edition_group IS NOT NULL AND f.edition_group=$2))
  AND (EXISTS(SELECT 1 FROM purchases p WHERE p.book_id=f.id AND p.user_id=$3) OR EXISTS(SELECT 1 FROM course_enrollments e WHERE e.book_id=f.id AND e.user_id=$3))`;

/** A code that covers the whole price: the book goes into the student's library at once. */
async function redeem(req, res, user, id) {
  const { code } = await body(req);
  const bookIds = await transaction(async client => {
    // one at a time for each student, or two codes sent together would both be used up
    await client.query('SELECT 1 FROM users WHERE id=$1 FOR NO KEY UPDATE', [user.id]);
    const book = await soldBook(client, id);
    if ((await client.query(OWNED, [book.id, book.edition_group, user.id])).rowCount) throw new Refused(409, 'You already own this course. It is in your library.');
    const { promo, price } = await quote(client, book, user, code, true);
    if (price.total > 0) throw new Refused(409, 'This code does not cover the whole price. Buy the book on WhatsApp.');
    const order = await createOrder(client, { user, clientKey: userCartKey(user, ''), items: [book], price, promoId: promo.id, currency: await siteCurrency(client) });
    return (await fulfilOrder(client, order.id, null)).bookIds;
  });
  for (const bookId of bookIds) await track(pool, 'purchase', { userId: user.id, bookId });
  return send(res, 201, { bookIds });
}

/** The site's address as the student sees it. */
const siteAddress = req => String(process.env.APP_URL || req.headers.origin || `http://${req.headers.host || 'localhost'}`).replace(/\/+$/, '');

/** The chat with the instructor. A discount code counts one use for each student who buys with it. */
async function whatsapp(req, res, id) {
  const data = await body(req);
  const user = await currentUser(req);
  if (data.code && !user) throw new Refused(401, 'Sign in to use a code.');
  const link = await transaction(async client => {
    const book = await soldBook(client, id);
    if (!book.whatsapp) throw new Refused(409, 'The instructor has not added a WhatsApp number yet.');
    let code = '', total = book.price;
    if (data.code) {
      const { promo, price } = await quote(client, book, user, data.code, true);
      if (price.total === 0) throw new Refused(409, 'This code covers the whole price. Use it on the book’s page.');
      await redeemPromo(client, promo.id, user.id);
      code = promo.code; total = price.total;
    }
    const message = bookMessage({ title: book.title, price: total, code, url: `${siteAddress(req)}/courses/${encodeURIComponent(book.id)}` }, await siteCurrency(client), data.language === 'ar' ? 'ar' : 'en');
    return chatLink(book.whatsapp, message);
  });
  return send(res, 200, { url: link });
}

export async function handleInstructorSalesRoute(req, res, url) {
  const page = url.pathname.match(/^\/api\/books\/([^/]+)\/(code|redeem|whatsapp)$/);
  const inStudio = url.pathname === '/api/instructor/sales' || url.pathname.startsWith('/api/instructor/promos');
  if (!inStudio && !(page && req.method === 'POST')) return NOT_HANDLED;
  try {
    if (inStudio) return await studio(req, res, url);
    const [, id, action] = page;
    if (action === 'whatsapp') return await whatsapp(req, res, id);
    const user = await currentUser(req);
    if (!user) throw new Refused(401, 'Sign in to use a code.');
    if (action === 'redeem') return await redeem(req, res, user, id);
    const { promo, price } = await quote(pool, await soldBook(pool, id), user, (await body(req)).code);
    return send(res, 200, { code: promo.code, description: describePromo({ ...promo, bookTitle: null }), ...price });
  } catch (error) {
    if (error instanceof Refused) return send(res, error.status, { error: error.message });
    throw error;
  }
}
