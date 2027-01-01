/**
 * Instructor earnings, worked out from paid course orders. Every order line records whose course it was
 * and their share at the time (server/lib/orders.js), so this only adds up what was fixed then.
 * Refunded orders drop out because only 'paid' orders count.
 */
import { earningOf, earningTotals } from '../../src/commerce/instructor.js';
import { bookChecks } from '../../src/courses/bookChecks.js';
import { MAX_DRAFTS } from '../../src/commerce/teaching.js';
import { appUrl, mailEnabled, sendMail } from './mail.js';

const SALES = `
  SELECT oi.book_id AS "bookId",oi.title_at_purchase AS title,o.currency,o.created_at AS at,
         COALESCE(oi.paid_price,oi.unit_price)::float AS paid,oi.instructor_share::float AS share
  FROM order_items oi JOIN orders o ON o.id=oi.order_id
  WHERE oi.instructor_id=$1 AND o.status='paid'
  ORDER BY o.created_at DESC`;

/** Everything one instructor sees on their Earnings page. */
export async function instructorEarnings(db, instructorId) {
  const [{ rows: [person] }, { rows: sales }, { rows: payouts }, { rows: books }] = await Promise.all([
    db.query('SELECT id,display_name AS name,email,role,instructor_share::float AS share FROM users WHERE id=$1', [instructorId]),
    db.query(SALES, [instructorId]),
    db.query('SELECT id,amount::float AS amount,currency,note,paid_at AS "paidAt" FROM instructor_payouts WHERE instructor_id=$1 ORDER BY paid_at DESC', [instructorId]),
    // their courses, one row per course (language editions together), with what is live
    db.query(
      `SELECT COALESCE(b.edition_group::text,b.id) AS key,(array_agg(b.title ORDER BY (b.language='en') DESC))[1] AS title,
              bool_or(b.status='published') AS live,MIN(b.price)::float AS price,
              (SELECT COUNT(*) FROM course_enrollments e WHERE e.book_id = ANY(array_agg(b.id)))::int AS "freeLearners"
       FROM books b WHERE b.created_by=$1 AND b.status<>'archived' AND b.draft_of IS NULL GROUP BY COALESCE(b.edition_group::text,b.id)`, [instructorId]),
  ]);
  if (!person) return null;
  const withEarning = sales.map(sale => ({ ...sale, earned: earningOf(sale.paid, sale.share) }));
  // each sold course, under the course's own key so editions share a row
  const { rows: keys } = await db.query('SELECT id,COALESCE(edition_group::text,id) AS key FROM books WHERE id = ANY($1::text[])', [[...new Set(sales.map(s => s.bookId))]]);
  const keyOf = new Map(keys.map(row => [row.id, row.key]));
  const perBook = new Map(books.map(b => [b.key, { ...b, sales: 0, byCurrency: {} }]));
  for (const sale of withEarning) {
    const key = keyOf.get(sale.bookId) || sale.bookId;
    if (!perBook.has(key)) perBook.set(key, { key, title: sale.title, live: false, price: null, freeLearners: 0, sales: 0, byCurrency: {} });
    const row = perBook.get(key);
    row.sales += 1;
    const c = row.byCurrency[sale.currency] ||= { revenue: 0, earned: 0 };
    c.revenue = Math.round((c.revenue + sale.paid) * 100) / 100;
    c.earned = Math.round((c.earned + sale.earned) * 100) / 100;
  }
  return {
    instructor: person,
    totals: earningTotals(withEarning, payouts),
    books: [...perBook.values()].sort((a, b) => b.sales - a.sales || String(a.title).localeCompare(String(b.title))),
    // the latest sales, without buyers' names or emails
    recent: withEarning.slice(0, 50).map(({ bookId, ...sale }) => sale),
    payouts,
  };
}

/** Every instructor (and anyone who was one and still has sales), for the admins' Instructors page. */
export async function instructorList(db) {
  const { rows: people } = await db.query(
    `SELECT u.id,u.display_name AS name,u.email,u.role,u.instructor_share::float AS share,(u.instructor_verified_at IS NOT NULL) AS verified,
            (SELECT COUNT(*) FROM books b WHERE b.created_by=u.id AND b.status<>'archived' AND b.draft_of IS NULL)::int AS books,
            (SELECT COUNT(*) FROM books b WHERE b.created_by=u.id AND b.review_requested_at IS NOT NULL AND b.status='draft')::int AS waiting,
            EXISTS(SELECT 1 FROM books b JOIN chapters c ON c.book_id=b.id JOIN lessons l ON l.chapter_id=c.id WHERE b.created_by=u.id AND (jsonb_array_length(CASE WHEN jsonb_typeof(l.content)='array' THEN l.content ELSE '[]'::jsonb END)>0 OR EXISTS(SELECT 1 FROM lesson_pages lp WHERE lp.lesson_id=l.id AND jsonb_array_length(lp.blocks)>0))) AS wrote,
            EXISTS(SELECT 1 FROM books b WHERE b.created_by=u.id AND (b.status='published' OR b.review_requested_at IS NOT NULL OR b.review_note IS NOT NULL)) AS sent,
            EXISTS(SELECT 1 FROM books b WHERE b.created_by=u.id AND b.status='published') AS published,
            (SELECT COUNT(*) FROM class_members m JOIN classes c ON c.id=m.class_id WHERE c.owner_id=u.id)::int AS students,
            (SELECT COUNT(*) FROM instructor_sales s WHERE s.instructor_id=u.id AND s.status='sold')::int AS sold
     FROM users u
     WHERE u.role='instructor' OR EXISTS(SELECT 1 FROM order_items oi WHERE oi.instructor_id=u.id)
     ORDER BY u.display_name`);
  const ids = people.map(p => p.id);
  const [{ rows: sales }, { rows: payouts }] = await Promise.all([
    db.query(
      `SELECT oi.instructor_id AS id,o.currency,COALESCE(oi.paid_price,oi.unit_price)::float AS paid,oi.instructor_share::float AS share
       FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE oi.instructor_id = ANY($1::uuid[]) AND o.status='paid'`, [ids]),
    db.query('SELECT instructor_id AS id,amount::float AS amount,currency FROM instructor_payouts WHERE instructor_id = ANY($1::uuid[])', [ids]),
  ]);
  return people.map(person => ({
    ...person,
    totals: earningTotals(
      sales.filter(s => s.id === person.id).map(s => ({ ...s, earned: earningOf(s.paid, s.share) })),
      payouts.filter(p => p.id === person.id),
    ),
  }));
}

/** What waits for an admin: new books with automatic checks, and new titles or prices. The oldest first. */
export async function bookReviews(db, books) {
  const { rows } = await db.query(
    `SELECT b.id,b.status,b.review_requested_at AS sent,b.pending_change->>'at' AS asked,u.display_name AS instructor FROM books b LEFT JOIN users u ON u.id=b.created_by
     WHERE b.draft_of IS NULL AND ((b.status='draft' AND b.review_requested_at IS NOT NULL) OR (b.status='published' AND b.pending_change IS NOT NULL))`);
  return rows.flatMap(row => {
    const book = books.find(item => item.id === row.id);
    if (!book) return [];
    const kind = row.status === 'draft' ? 'book' : 'change';
    return [{ id: row.id, kind, title: book.title, instructor: row.instructor, price: book.price, feePaid: book.feePaid === true, at: new Date(kind === 'book' ? row.sent : row.asked).toISOString(), checks: kind === 'book' ? bookChecks(book, books) : null }];
  }).sort((a, b) => a.at.localeCompare(b.at));
}

/** Paid books by instructors with their one-time fee, one row for each book (translations share the fee). */
export async function instructorFees(db) {
  const { rows } = await db.query(
    `SELECT (array_agg(b.title ORDER BY (b.language='en') DESC))[1] AS title,(array_agg(u.display_name))[1] AS instructor,MAX(b.fee_paid_at) AS "paidAt",bool_or(b.status='published') AS live
     FROM books b JOIN users u ON u.id=b.created_by AND u.role='instructor' WHERE b.price>0 AND b.status<>'archived' AND b.draft_of IS NULL
     GROUP BY COALESCE(b.edition_group::text,b.id) ORDER BY MAX(b.fee_paid_at) DESC NULLS FIRST,1`);
  return rows;
}

/** Writes the same email to every admin. Fire-and-forget; nothing without SMTP. */
async function emailAdmins(db, { subject, words, path, button }) {
  if (!mailEnabled()) return;
  try {
    const { rows } = await db.query("SELECT email FROM users WHERE role='admin'");
    const link = `${appUrl()}${path}`;
    const safe = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    const html = `<p style="white-space:pre-line">${safe(words)}</p><p><a href="${safe(link)}">${safe(button)}</a></p>`;
    for (const admin of rows) sendMail({ to: admin.email, subject: subject.replace(/[\r\n]+/g, ' '), text: `${words}\n\n${link}`, html }).catch(error => console.error('Admin email failed:', error.message));
  } catch (error) {
    console.error('Admin email failed:', error.message);
  }
}

/** Tells the admins that an instructor sent a book for review. */
export const emailAdminsBookReview = (db, { title, instructor }) => emailAdmins(db, {
  subject: `Book waiting for review: ${title}`, words: `${instructor || 'An instructor'} sent “${title}” for review. Open the Studio to read it and publish it.`, path: '/studio', button: 'Open the Studio',
});

/** Tells the admins what an instructor changed in a published book. */
export const emailAdminsBookUpdate = (db, { title, instructor, changes, pending }) => {
  const some = (rows, word) => (rows.length ? [`${word}: ${rows.map(l => `“${l.title}”`).slice(0, 20).join(', ')}`] : []);
  const what = [...some(changes.changed, 'Changed lessons'), ...some(changes.added, 'New lessons'), ...some(changes.removed, 'Removed lessons'), ...(changes.details.length ? [`Details: ${changes.details.join(', ')}`] : [])];
  const waits = pending ? ' A new title or price waits for you.' : '';
  return emailAdmins(db, { subject: `Book updated: ${title}`, words: `${instructor || 'An instructor'} updated “${title}”.${waits}${what.length ? `\n${what.join('\n')}` : ''}`, path: '/studio', button: 'Open the Studio' });
};

/** Tells the admins that someone started teaching. */
export const emailAdminsNewInstructor = (db, { name }) => emailAdmins(db, {
  subject: `New instructor: ${name}`, words: `${name} started teaching and can write drafts now. Nothing is published before your review.`, path: '/studio', button: 'Open the Studio',
});

/** An instructor may keep a limited number of unpublished books (a book and its translation count once). True: no room for another. */
export async function draftsFull(db, user) {
  if (user.role === 'admin') return false;
  const { rows: [row] } = await db.query("SELECT COUNT(DISTINCT COALESCE(edition_group::text,id))::int AS n FROM books WHERE created_by=$1 AND status='draft' AND draft_of IS NULL", [user.id]);
  return row.n >= MAX_DRAFTS;
}
export const DRAFTS_FULL = `You can have up to ${MAX_DRAFTS} unpublished books. Finish or delete one first.`;
