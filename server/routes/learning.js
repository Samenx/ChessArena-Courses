import { pool } from '../../db/pool.js';
import { canIncludeCourseDrafts } from '../../src/courses/authorization.js';
import { awardBadgeIfEarned, track } from '../features.js';
import { issueVoucher } from '../lib/rewards.js';
import { send, sendPrepared, body, NOT_HANDLED } from '../lib/http.js';
import { currentUser, requireUser } from '../lib/auth.js';
import { userCartKey } from '../lib/cart.js';
import { booksAnswer, premiumOpensSql } from '../lib/catalog.js';
import { recordActivity } from '../lib/activity.js';

/** Catalogue, enrollment and course progress. Returns NOT_HANDLED when the request is for another route. */
export async function handleLearningRoute(req, res, url) {
  if (req.method === 'GET' && url.pathname === '/api/books') {
    const user = await currentUser(req);
    return sendPrepared(
      res,
      await booksAnswer(
        url.searchParams.get('compact') === '1',
        url.searchParams.get('includeDrafts') === '1' && canIncludeCourseDrafts(user),
        url.searchParams.get('clientId') || '',
        user?.id || null,
        user?.role === 'admin',
        user?.role === 'instructor',
      ),
    );
  }
  const enrollmentMatch = url.pathname.match(/^\/api\/books\/([^/]+)\/enroll$/);
  if (req.method === 'POST' && enrollmentMatch) {
    const user = await requireUser(req, res);
    if (!user) return;
    const { rows } = await pool.query(
      `SELECT b.id,b.price,EXISTS(SELECT 1 FROM chapters c JOIN lessons l ON l.chapter_id=c.id WHERE c.book_id=b.id) AS has_content FROM books b WHERE b.id=$1 AND b.status='published'`,
      [enrollmentMatch[1]],
    );
    if (!rows.length) return send(res, 404, { error: 'Course not found.' });
    if (Number(rows[0].price) > 0) return send(res, 409, { error: 'This course requires purchase before enrollment.' });
    if (!rows[0].has_content) return send(res, 409, { error: 'This course is still being prepared.' });
    await pool.query(
      'INSERT INTO course_enrollments(user_id,book_id) VALUES($1,$2) ON CONFLICT(user_id,book_id) DO NOTHING',
      [user.id, rows[0].id],
    );
    await track(pool, 'enroll', {
      userId: user.id,
      clientId: url.searchParams.get('clientId') || '',
      bookId: rows[0].id,
    });
    await pool.query('DELETE FROM cart_items WHERE client_key=$1 AND book_id=$2', [
      userCartKey(user, url.searchParams.get('clientId') || ''),
      rows[0].id,
    ]);
    return send(res, 200, { ok: true, bookId: rows[0].id, enrolled: true });
  }
  if (url.pathname === '/api/progress' && req.method === 'GET') {
    const user = await requireUser(req, res);
    if (!user) return;
    const { rows } = await pool.query(
      `SELECT cp.book_id AS "bookId",cp.lesson_index AS "lessonIndex",CASE WHEN totals.lesson_count=0 THEN 0 ELSE ROUND((COALESCE(done.completed_count,0)::numeric/totals.lesson_count)*100)::int END AS progress,cp.updated_at AS "lastOpenedAt",cp.last_lesson_id AS "lessonId",cp.last_page_index AS "pageIndex",COALESCE(done.completed_ids,ARRAY[]::uuid[]) AS "completedLessonIds",COALESCE(done.page_indices,'{}'::jsonb) AS "lessonPages",COALESCE(done.page_ids,'{}'::jsonb) AS "lessonPageIds",COALESCE(done.exercise_ids,'{}'::jsonb) AS "lessonExercises" FROM course_progress cp CROSS JOIN LATERAL(SELECT COUNT(l.id)::int AS lesson_count FROM chapters c LEFT JOIN lessons l ON l.chapter_id=c.id WHERE c.book_id=cp.book_id) totals LEFT JOIN LATERAL(SELECT COUNT(*) FILTER(WHERE completed_at IS NOT NULL)::int AS completed_count,array_agg(lesson_id) FILTER(WHERE completed_at IS NOT NULL) AS completed_ids,jsonb_object_agg(lesson_id::text,page_index) AS page_indices,jsonb_object_agg(lesson_id::text,page_id) AS page_ids,jsonb_object_agg(lesson_id::text,completed_exercises) AS exercise_ids FROM lesson_progress WHERE user_id=cp.user_id AND book_id=cp.book_id) done ON TRUE WHERE cp.user_id=$1`,
      [user.id],
    );
    return send(res, 200, Object.fromEntries(rows.map(row => [row.bookId, row])));
  }
  const progressMatch = url.pathname.match(/^\/api\/progress\/([^/]+)$/);
  if (progressMatch && req.method === 'PUT') {
    const user = await requireUser(req, res);
    if (!user) return;
    const data = await body(req),
      lessonIndex = Number(data.lessonIndex),
      pageIndex = Number(data.pageIndex ?? 0),
      completed = data.completed ?? false;
    if (!Number.isInteger(lessonIndex) || lessonIndex < 0)
      return send(res, 400, { error: 'Lesson index must be a non-negative integer.' });
    if (!Number.isInteger(pageIndex) || pageIndex < 0)
      return send(res, 400, { error: 'Page index must be a non-negative integer.' });
    if (typeof completed !== 'boolean') return send(res, 400, { error: 'Lesson completion must be true or false.' });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: lessons } = await client.query(
        `SELECT l.id,l.content,ARRAY(SELECT p.id FROM lesson_pages p WHERE p.lesson_id=l.id ORDER BY p.position) AS page_ids,CASE WHEN EXISTS(SELECT 1 FROM lesson_pages p WHERE p.lesson_id=l.id) THEN (SELECT COUNT(*)::int FROM lesson_pages p WHERE p.lesson_id=l.id) WHEN jsonb_typeof(l.content)='array' THEN GREATEST(1,jsonb_array_length(l.content)) ELSE 1 END AS page_count FROM books b JOIN chapters c ON c.book_id=b.id JOIN lessons l ON l.chapter_id=c.id WHERE b.id=$1 AND (EXISTS(SELECT 1 FROM purchases p WHERE p.book_id IN (SELECT f.id FROM books f WHERE f.id=b.id OR f.edition_group=b.edition_group) AND p.user_id=$2) OR EXISTS(SELECT 1 FROM course_enrollments e WHERE e.book_id IN (SELECT f.id FROM books f WHERE f.id=b.id OR f.edition_group=b.edition_group) AND e.user_id=$2) OR (b.status='published' AND ${premiumOpensSql('$2::uuid', 'b')})) ORDER BY c.position,l.position`,
        [progressMatch[1], user.id],
      );
      if (!lessons.length) {
        await client.query('ROLLBACK');
        return send(res, 403, { error: 'Only enrolled courses with lessons can save study progress.' });
      }
      const resolvedIndex = data.lessonId ? lessons.findIndex(item => item.id === data.lessonId) : lessonIndex;
      if (resolvedIndex < 0 || resolvedIndex >= lessons.length) {
        await client.query('ROLLBACK');
        return send(res, 403, { error: 'That lesson is not part of an enrolled course.' });
      }
      if (data.lessonId && resolvedIndex !== lessonIndex) {
        await client.query('ROLLBACK');
        return send(res, 400, { error: 'Lesson index does not match course order.' });
      }
      const target = lessons[resolvedIndex];
      if (pageIndex >= target.page_count) {
        await client.query('ROLLBACK');
        return send(res, 400, { error: 'Page index is outside this lesson.' });
      }
      if (
        data.pageId !== undefined &&
        data.pageId !== null &&
        (typeof data.pageId !== 'string' || !(target.page_ids || []).includes(data.pageId))
      ) {
        await client.query('ROLLBACK');
        return send(res, 400, { error: 'That page is not part of this lesson.' });
      }
      const pageId = data.pageId || null;
      let exerciseId = null;
      const {
        rows: [before],
      } = await client.query('SELECT progress FROM course_progress WHERE user_id=$1 AND book_id=$2', [
        user.id,
        progressMatch[1],
      ]);
      if (data.exerciseCompleted !== undefined && typeof data.exerciseCompleted !== 'boolean') {
        await client.query('ROLLBACK');
        return send(res, 400, { error: 'Exercise completion must be true or false.' });
      }
      if (data.exerciseCompleted === true) {
        if (typeof data.exerciseId !== 'string' || !data.exerciseId.trim()) {
          await client.query('ROLLBACK');
          return send(res, 400, { error: 'A lesson exercise is required.' });
        }
        const block = (Array.isArray(target.content) ? target.content : []).find(
          item =>
            item?.id === data.exerciseId &&
            (item?.type === 'exercise' || item?.type === 'quiz' || (item?.type === 'position' && item?.expectedMove)),
        );
        if (!block) {
          await client.query('ROLLBACK');
          return send(res, 400, { error: 'That exercise is not part of this lesson.' });
        }
        exerciseId = data.exerciseId;
      }
      await client.query(
        `INSERT INTO lesson_progress(user_id,book_id,lesson_id,page_index,page_id,completed_exercises,completed_at,last_opened_at) VALUES($1,$2,$3,$4,$7::uuid,CASE WHEN $6::text IS NULL THEN '[]'::jsonb ELSE jsonb_build_array($6::text) END,CASE WHEN $5::boolean THEN NOW() ELSE NULL END,NOW()) ON CONFLICT(user_id,lesson_id) DO UPDATE SET page_index=EXCLUDED.page_index,page_id=CASE WHEN $7::uuid IS NULL THEN lesson_progress.page_id ELSE EXCLUDED.page_id END,last_opened_at=NOW(),completed_at=CASE WHEN $5::boolean THEN COALESCE(lesson_progress.completed_at,NOW()) ELSE lesson_progress.completed_at END,completed_exercises=CASE WHEN $6::text IS NULL OR lesson_progress.completed_exercises ? $6::text THEN lesson_progress.completed_exercises ELSE lesson_progress.completed_exercises || jsonb_build_array($6::text) END`,
        [user.id, progressMatch[1], target.id, pageIndex, completed, exerciseId, pageId],
      );
      const {
        rows: [summary],
      } = await client.query(
        `SELECT COUNT(*) FILTER(WHERE completed_at IS NOT NULL)::int AS completed_count,COALESCE(array_agg(lesson_id) FILTER(WHERE completed_at IS NOT NULL),ARRAY[]::uuid[]) AS completed_ids,COALESCE(jsonb_object_agg(lesson_id::text,page_index),'{}'::jsonb) AS page_indices,COALESCE(jsonb_object_agg(lesson_id::text,page_id),'{}'::jsonb) AS page_ids,COALESCE(jsonb_object_agg(lesson_id::text,completed_exercises),'{}'::jsonb) AS exercise_ids FROM lesson_progress WHERE user_id=$1 AND book_id=$2`,
        [user.id, progressMatch[1]],
      );
      const progress = Math.round((summary.completed_count / lessons.length) * 100);
      const {
        rows: [saved],
      } = await client.query(
        `INSERT INTO course_progress(user_id,book_id,lesson_index,progress,updated_at,last_lesson_id,last_page_index) VALUES($1,$2,$3,$4,NOW(),$5,$6) ON CONFLICT(user_id,book_id) DO UPDATE SET lesson_index=EXCLUDED.lesson_index,progress=EXCLUDED.progress,updated_at=NOW(),last_lesson_id=EXCLUDED.last_lesson_id,last_page_index=EXCLUDED.last_page_index RETURNING lesson_index AS "lessonIndex",progress,updated_at AS "lastOpenedAt",last_lesson_id AS "lessonId",last_page_index AS "pageIndex"`,
        [user.id, progressMatch[1], resolvedIndex, progress, target.id, pageIndex],
      );
      const badge = await awardBadgeIfEarned(client, user.id, progressMatch[1]);
      await client.query('COMMIT');
      if (completed)
        await track(pool, 'lesson_complete', { userId: user.id, bookId: progressMatch[1], lessonId: target.id });
      if (progress === 100 && (before?.progress ?? 0) < 100)
        await track(pool, 'course_complete', { userId: user.id, bookId: progressMatch[1] });
      if (badge) await track(pool, 'badge_earned', { userId: user.id, bookId: progressMatch[1] });
      // finishing the course gives its voucher, once; a failure here must not lose the saved progress
      let voucher = null;
      if (progress === 100) {
        try { voucher = await issueVoucher(pool, user.id, progressMatch[1]); } catch (error) { console.error('Voucher not issued:', error.message); }
        if (voucher) await track(pool, 'voucher_earned', { userId: user.id, bookId: progressMatch[1] });
      }
      await recordActivity(pool, user.id, req);
      return send(res, 200, {
        ...saved,
        badge,
        voucher,
        completedLessonIds: summary.completed_ids,
        lessonPages: summary.page_indices,
        lessonPageIds: summary.page_ids,
        lessonExercises: summary.exercise_ids,
      });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
  return NOT_HANDLED;
}
