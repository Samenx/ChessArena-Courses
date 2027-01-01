/**
 * An instructor's own sales (table instructor_sales): a request when a student presses Buy, a sale when the
 * student gets the book. The instructor and the student arrange the money themselves; this only keeps the list.
 */
import { appUrl, composeEmail, mailEnabled, sendMail } from './mail.js';
import { findPromo, redeemPromo } from './promos.js';
import { promoProblem } from '../../src/commerce/promo.js';

const SAME_BOOK = 'SELECT f.id FROM books b JOIN books f ON f.id=b.id OR (b.edition_group IS NOT NULL AND f.edition_group=b.edition_group) WHERE b.id=';
const ROW = `s.id,s.title,s.price::float AS price,s.currency,s.code,s.created_at AS "createdAt",s.sold_at AS "soldAt",(SELECT display_name FROM users u WHERE u.id=s.user_id) AS student,(s.user_id IS NULL) AS "studentGone"`;

/** A signed-in student pressed Buy: one open request for each book, with the price they saw last. True when it is a new one. */
export async function requestSale(db, { book, user, price, promo = null, currency }) {
  const { rows: [row] } = await db.query(
    `INSERT INTO instructor_sales(instructor_id,user_id,book_id,title,price,currency,promo_id,code) VALUES($1,$2,$3,$4,$5,$6,$7,$8)
     ON CONFLICT(user_id,book_id) WHERE status='waiting' DO UPDATE SET instructor_id=EXCLUDED.instructor_id,title=EXCLUDED.title,price=EXCLUDED.price,currency=EXCLUDED.currency,promo_id=EXCLUDED.promo_id,code=EXCLUDED.code,created_at=NOW() RETURNING (xmax=0) AS fresh`,
    [book.seller, user.id, book.id, book.title, price, currency.code, promo?.id || null, promo?.code || '']);
  return row.fresh;
}

/**
 * The student now has the book. Closes their request, or adds a sale when there was none, and counts the
 * discount they bought with. `gift`: the code that gave them the book; one that was not made for a paid
 * student means they got it for free. Runs inside the caller's transaction, which has locked the student.
 */
export async function recordSale(client, { book, userId, currency, gift = null, saleId = null }) {
  const { rows } = await client.query(
    `SELECT id,price::float AS price,code FROM instructor_sales WHERE user_id=$1 AND status='waiting' AND book_id IN (${SAME_BOOK}$2)
     ORDER BY (id=$3::uuid) DESC NULLS LAST,created_at DESC FOR UPDATE`, [userId, book.id, saleId]);
  const [request, ...others] = rows;
  const free = Boolean(gift) && !gift.paidStudent;
  const price = free ? 0 : request?.price ?? book.price;
  const code = free ? gift.code : request?.code || gift?.code || '';
  if (request) await client.query("UPDATE instructor_sales SET status='sold',sold_at=NOW(),price=$2,code=$3 WHERE id=$1", [request.id, price, code]);
  else await client.query(
    `INSERT INTO instructor_sales(instructor_id,user_id,book_id,title,price,currency,promo_id,code,status,sold_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'sold',NOW())`,
    [book.seller, userId, book.id, book.title, price, currency.code, gift?.id || null, code]);
  if (others.length) await client.query("UPDATE instructor_sales SET status='dismissed' WHERE id=ANY($1::uuid[])", [others.map(row => row.id)]);
  // the price was agreed, so the sale stands even when others finished the code meanwhile; it just counts no further
  if (!free && request?.code) {
    const promo = await findPromo(client, request.code, true);
    if (promo && (!promo.maxUses || Number(promo.usedCount) < Number(promo.maxUses))) await redeemPromo(client, promo.id, userId);
  }
}

/** Everything on the instructor's Selling page about their sales. Names only: no email, no phone. */
export async function saleList(db, instructorId) {
  const [{ rows: waiting }, { rows: sold }, { rows: totals }] = await Promise.all([
    db.query(`SELECT ${ROW} FROM instructor_sales s WHERE s.instructor_id=$1 AND s.status='waiting' AND s.user_id IS NOT NULL ORDER BY s.created_at DESC LIMIT 200`, [instructorId]),
    db.query(`SELECT ${ROW} FROM instructor_sales s WHERE s.instructor_id=$1 AND s.status='sold' ORDER BY s.sold_at DESC LIMIT 200`, [instructorId]),
    db.query("SELECT currency,COUNT(*)::int AS copies,SUM(price)::float AS total FROM instructor_sales WHERE instructor_id=$1 AND status='sold' GROUP BY currency ORDER BY copies DESC", [instructorId]),
  ]);
  // a request whose discount others used up since: the instructor decides
  for (const row of waiting) if (row.code) row.codeProblem = promoProblem(await findPromo(db, row.code));
  return { waiting, sold, totals };
}

/** Tells someone about their book. Fire-and-forget; nothing without SMTP. `kind`: a text in lib/mail.js. */
export async function emailAboutBook(kind, { to, name, title, note = '', language, path }) {
  if (!mailEnabled() || !to) return;
  try {
    await sendMail({ to, ...composeEmail(kind, { link: `${appUrl()}${path}`, name, language, title, message: note }) });
  } catch (error) { console.error('Book email failed:', error.message); }
}
