import { pool } from '../../db/pool.js';
import { send, body, NOT_HANDLED } from '../lib/http.js';
import { currentUser, requireUser } from '../lib/auth.js';
import { validateReview } from '../../src/courses/reviews.js';
import { premiumSql } from '../lib/catalog.js';

/** Books in the same edition group as `bookId` (the course in every language). */
const EDITION_IDS = `SELECT f.id FROM books b JOIN books f ON f.id=b.id OR (b.edition_group IS NOT NULL AND f.edition_group=b.edition_group) WHERE b.id=$1`;

async function ownsCourse(userId, bookId) {
  const { rowCount } = await pool.query(
    `SELECT 1 WHERE EXISTS(SELECT 1 FROM purchases WHERE user_id=$2 AND book_id IN (${EDITION_IDS})) OR EXISTS(SELECT 1 FROM course_enrollments WHERE user_id=$2 AND book_id IN (${EDITION_IDS})) OR ${premiumSql('$2::uuid')}`,
    [bookId, userId],
  );
  return rowCount > 0;
}

/** Ratings and reviews of a course. Returns NOT_HANDLED when the request is for another route. */
export async function handleReviewRoute(req, res, url) {
  const match = url.pathname.match(/^\/api\/books\/([^/]+)\/reviews$/);
  if (!match) return NOT_HANDLED;
  const bookId = decodeURIComponent(match[1]);
  const { rowCount: exists } = await pool.query("SELECT 1 FROM books WHERE id=$1 AND status='published'", [bookId]);
  if (!exists) return send(res, 404, { error: 'Course not found.' });

  if (req.method === 'GET') {
    const user = await currentUser(req);
    const { rows } = await pool.query(
      `SELECT r.id,r.rating,r.body,r.created_at AS "createdAt",r.updated_at AS "updatedAt",u.display_name AS name,u.avatar,u.id AS "userId",(r.user_id=$2::uuid) AS mine
       FROM course_reviews r JOIN users u ON u.id=r.user_id WHERE r.book_id IN (${EDITION_IDS})
       ORDER BY (r.user_id=$2::uuid) DESC NULLS LAST, (r.body<>'') DESC, r.updated_at DESC LIMIT 100`,
      [bookId, user?.id || null],
    );
    const { rows: [summary] } = await pool.query(
      `SELECT COALESCE(ROUND(AVG(rating)::numeric,1)::float,0) AS average,COUNT(*)::int AS count,
        json_build_object('5',COUNT(*) FILTER(WHERE rating=5),'4',COUNT(*) FILTER(WHERE rating=4),'3',COUNT(*) FILTER(WHERE rating=3),'2',COUNT(*) FILTER(WHERE rating=2),'1',COUNT(*) FILTER(WHERE rating=1)) AS histogram
       FROM course_reviews WHERE book_id IN (${EDITION_IDS})`,
      [bookId],
    );
    const canReview = Boolean(user) && (await ownsCourse(user.id, bookId));
    return send(res, 200, { ...summary, canReview, reviews: rows.map(({ userId, ...row }) => ({ ...row, mine: Boolean(row.mine) })) });
  }

  if (req.method === 'PUT') {
    const user = await requireUser(req, res);
    if (!user) return;
    if (!(await ownsCourse(user.id, bookId))) return send(res, 403, { error: 'Only learners who have the course can review it.' });
    const result = validateReview(await body(req));
    if (result.error) return send(res, 400, { error: result.error });
    // A learner keeps a single review across the course's editions.
    await pool.query(`DELETE FROM course_reviews WHERE user_id=$1 AND book_id IN (${EDITION_IDS.replace('$1', '$2')}) AND book_id<>$2`, [user.id, bookId]);
    const { rows } = await pool.query(
      `INSERT INTO course_reviews(user_id,book_id,rating,body) VALUES($1,$2,$3,$4)
       ON CONFLICT(user_id,book_id) DO UPDATE SET rating=EXCLUDED.rating,body=EXCLUDED.body,updated_at=NOW()
       RETURNING id,rating,body,created_at AS "createdAt",updated_at AS "updatedAt"`,
      [user.id, bookId, result.rating, result.body],
    );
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
