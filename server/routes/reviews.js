import { pool } from '../../db/pool.js';
import { send, body, NOT_HANDLED } from '../lib/http.js';
import { currentUser, requireUser, requireAdmin } from '../lib/auth.js';
import { validateReview } from '../../src/courses/reviews.js';
import { notifyInstructor } from '../lib/instructorPage.js';
import { courseInstructor } from '../lib/orders.js';
import { premiumOpensSql } from '../lib/catalog.js';

/** Books in the same edition group as `bookId` (the course in every language). */
const EDITION_IDS = `SELECT f.id FROM books b JOIN books f ON f.id=b.id OR (b.edition_group IS NOT NULL AND f.edition_group=b.edition_group) WHERE b.id=$1`;

async function ownsCourse(userId, bookId) {
  const { rowCount } = await pool.query(
    `SELECT 1 WHERE EXISTS(SELECT 1 FROM purchases WHERE user_id=$2 AND book_id IN (${EDITION_IDS})) OR EXISTS(SELECT 1 FROM course_enrollments WHERE user_id=$2 AND book_id IN (${EDITION_IDS})) OR EXISTS(SELECT 1 FROM books b WHERE b.id=$1 AND b.status='published' AND ${premiumOpensSql('$2::uuid', 'b')})`,
    [bookId, userId],
  );
  return rowCount > 0;
}

export const REPORT_REASONS = ['spam', 'offensive', 'off_topic', 'other'];
/** Reports from this many different people hide a review until an admin decides. */
export const AUTO_HIDE_REPORTS = 3;

/** Reported reviews for admins, and their decision: hide the review, or keep it. */
async function handleModeration(req, res, url) {
  if (req.method === 'GET' && url.pathname === '/api/admin/review-reports') {
    const user = await requireAdmin(req, res); if (!user) return;
    const { rows } = await pool.query(
      `SELECT r.id,r.book_id AS "bookId",b.title AS "bookTitle",r.rating,r.body,r.updated_at AS "updatedAt",(r.hidden_at IS NOT NULL) AS hidden,
         u.display_name AS author,COUNT(x.*)::int AS reports,array_agg(DISTINCT x.reason) AS reasons,MAX(x.created_at) AS "lastReport"
       FROM course_reviews r JOIN review_reports x ON x.review_id=r.id JOIN users u ON u.id=r.user_id JOIN books b ON b.id=r.book_id
       WHERE r.reviewed_at IS NULL OR x.created_at > r.reviewed_at
       GROUP BY r.id,b.title,u.display_name ORDER BY (r.hidden_at IS NOT NULL) DESC, MAX(x.created_at) DESC LIMIT 200`);
    return send(res, 200, rows);
  }
  // hide: off the course page; keep: shown (again), and the reports so far are settled
  const m = url.pathname.match(/^\/api\/admin\/reviews\/([0-9a-f-]{36})\/(hide|keep)$/i);
  if (req.method === 'POST' && m) {
    const user = await requireAdmin(req, res); if (!user) return;
    const { rowCount } = await pool.query(`UPDATE course_reviews SET hidden_at=${m[2] === 'hide' ? 'NOW()' : 'NULL'},reviewed_at=NOW() WHERE id=$1`, [m[1]]);
    if (!rowCount) return send(res, 404, { error: 'Review not found.' });
    return send(res, 200, { ok: true });
  }
  return NOT_HANDLED;
}

/** Ratings and reviews of a course. Returns NOT_HANDLED when the request is for another route. */
export async function handleReviewRoute(req, res, url) {
  if (url.pathname.startsWith('/api/admin/review')) return handleModeration(req, res, url);
  const report = url.pathname.match(/^\/api\/books\/[^/]+\/reviews\/([0-9a-f-]{36})\/report$/i);
  if (report && req.method === 'POST') {
    const user = await requireUser(req, res); if (!user) return;
    const data = await body(req, { max: 2_000 });
    const reason = REPORT_REASONS.includes(data.reason) ? data.reason : 'other';
    const { rows: [review] } = await pool.query('SELECT user_id FROM course_reviews WHERE id=$1', [report[1]]);
    if (!review) return send(res, 404, { error: 'Review not found.' });
    if (review.user_id === user.id) return send(res, 400, { error: 'You cannot report your own review.' });
    await pool.query('INSERT INTO review_reports(review_id,user_id,reason) VALUES($1,$2,$3) ON CONFLICT(review_id,user_id) DO UPDATE SET reason=EXCLUDED.reason,created_at=NOW()', [report[1], user.id, reason]);
    // enough separate reports since the last admin decision: hidden until an admin looks
    await pool.query(
      `UPDATE course_reviews r SET hidden_at=NOW() WHERE r.id=$1 AND r.hidden_at IS NULL
       AND (SELECT COUNT(*) FROM review_reports x WHERE x.review_id=r.id AND (r.reviewed_at IS NULL OR x.created_at > r.reviewed_at)) >= $2`,
      [report[1], AUTO_HIDE_REPORTS],
    );
    return send(res, 200, { ok: true });
  }
  // the instructor of the book answers a review ('' takes the answer back)
  const answer = url.pathname.match(/^\/api\/books\/[^/]+\/reviews\/([0-9a-f-]{36})\/reply$/i);
  if (answer && req.method === 'PUT') {
    const user = await requireUser(req, res); if (!user) return;
    const { rows: [review] } = await pool.query('SELECT id,book_id,user_id FROM course_reviews WHERE id=$1 AND hidden_at IS NULL', [answer[1]]);
    if (!review) return send(res, 404, { error: 'Review not found.' });
    if ((await courseInstructor(pool, review.book_id))?.id !== user.id || review.user_id === user.id) return send(res, 403, { error: 'Only the instructor of this book can answer its reviews.' });
    const { reply } = await body(req, { max: 10_000 });
    if (typeof reply !== 'string' || reply.trim().length > 1000) return send(res, 400, { error: 'An answer can have up to 1000 characters.' });
    await pool.query("UPDATE course_reviews SET reply=$2,replied_at=CASE WHEN $2='' THEN NULL ELSE NOW() END WHERE id=$1", [review.id, reply.trim()]);
    return send(res, 200, { ok: true });
  }
  const match = url.pathname.match(/^\/api\/books\/([^/]+)\/reviews$/);
  if (!match) return NOT_HANDLED;
  const bookId = decodeURIComponent(match[1]);
  const { rowCount: exists } = await pool.query("SELECT 1 FROM books WHERE id=$1 AND status='published'", [bookId]);
  if (!exists) return send(res, 404, { error: 'Course not found.' });

  if (req.method === 'GET') {
    const user = await currentUser(req);
    const { rows } = await pool.query(
      `SELECT r.id,r.rating,r.body,r.reply,r.created_at AS "createdAt",r.updated_at AS "updatedAt",u.display_name AS name,u.avatar,u.id AS "userId",(r.user_id=$2::uuid) AS mine,
         (r.hidden_at IS NOT NULL) AS hidden,EXISTS(SELECT 1 FROM review_reports x WHERE x.review_id=r.id AND x.user_id=$2::uuid) AS reported
       FROM course_reviews r JOIN users u ON u.id=r.user_id WHERE r.book_id IN (${EDITION_IDS}) AND (r.hidden_at IS NULL OR r.user_id=$2::uuid)
       ORDER BY (r.user_id=$2::uuid) DESC NULLS LAST, (r.body<>'') DESC, r.updated_at DESC LIMIT 100`,
      [bookId, user?.id || null],
    );
    const { rows: [summary] } = await pool.query(
      `SELECT COALESCE(ROUND(AVG(rating)::numeric,1)::float,0) AS average,COUNT(*)::int AS count,
        json_build_object('5',COUNT(*) FILTER(WHERE rating=5),'4',COUNT(*) FILTER(WHERE rating=4),'3',COUNT(*) FILTER(WHERE rating=3),'2',COUNT(*) FILTER(WHERE rating=2),'1',COUNT(*) FILTER(WHERE rating=1)) AS histogram
       FROM course_reviews WHERE book_id IN (${EDITION_IDS}) AND hidden_at IS NULL`,
      [bookId],
    );
    const teacher = await courseInstructor(pool, bookId);
    const canReview = Boolean(user) && teacher?.id !== user.id && (await ownsCourse(user.id, bookId));
    return send(res, 200, { ...summary, canReview, canReply: Boolean(user) && teacher?.id === user.id, canReport: Boolean(user), canModerate: user?.role === 'admin', reviews: rows.map(({ userId, ...row }) => ({ ...row, mine: Boolean(row.mine) })) });
  }

  if (req.method === 'PUT') {
    const user = await requireUser(req, res);
    if (!user) return;
    if (!(await ownsCourse(user.id, bookId))) return send(res, 403, { error: 'Only learners who have the course can review it.' });
    if ((await courseInstructor(pool, bookId))?.id === user.id) return send(res, 403, { error: 'You cannot review your own book.' });
    const result = validateReview(await body(req));
    if (result.error) return send(res, 400, { error: result.error });
    // A learner keeps a single review across the course's editions.
    await pool.query(`DELETE FROM course_reviews WHERE user_id=$1 AND book_id IN (${EDITION_IDS.replace('$1', '$2')}) AND book_id<>$2`, [user.id, bookId]);
    const { rows } = await pool.query(
      `INSERT INTO course_reviews(user_id,book_id,rating,body) VALUES($1,$2,$3,$4)
       ON CONFLICT(user_id,book_id) DO UPDATE SET rating=EXCLUDED.rating,body=EXCLUDED.body,updated_at=NOW()
       RETURNING id,rating,body,created_at AS "createdAt",updated_at AS "updatedAt",(xmax=0) AS fresh`,
      [user.id, bookId, result.rating, result.body],
    );
    const { fresh } = rows[0];
    delete rows[0].fresh;
    if (fresh) {
      const teacher = await courseInstructor(pool, bookId);
      const { rows: [book] } = await pool.query('SELECT title FROM books WHERE id=$1', [bookId]);
      if (teacher && teacher.id !== user.id) notifyInstructor(pool, teacher.id, 'review', { book: book.title, student: user.name, stars: result.rating }, `/courses/${encodeURIComponent(bookId)}`);
    }
    return send(res, 200, rows[0]);
  }

  if (req.method === 'DELETE') {
    const user = await requireUser(req, res);
    if (!user) return;
    await pool.query(`DELETE FROM course_reviews WHERE user_id=$1 AND book_id IN (${EDITION_IDS.replace('$1', '$2')})`, [user.id, bookId]);
    return send(res, 200, { ok: true });
  }
  return send(res, 405, { error: 'Method not allowed.' });
}
