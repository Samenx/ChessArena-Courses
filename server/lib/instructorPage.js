/** The public side of an instructor: their address, what visitors see, a book's numbers, and notifications. */
import { randomInt } from 'node:crypto';
import { CODE_ALPHABET } from './orders.js';
import { pushToUsers } from './push.js';
import { handleFromName, normalizeProfile } from '../../src/commerce/teaching.js';
import { translate } from '../../src/i18n.arabic.js';

const tail = () => Array.from({ length: 4 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('').toLowerCase();

/** The address of an instructor's page; made from their name the first time. They can change it in the Studio. */
export async function ensureHandle(db, userId) {
  const { rows: [user] } = await db.query('SELECT display_name AS name,instructor_handle AS handle FROM users WHERE id=$1', [userId]);
  if (!user || user.handle) return user?.handle || '';
  const wanted = handleFromName(user.name);
  for (const handle of [wanted, ...Array.from({ length: 5 }, () => `${wanted || 'coach'}-${tail()}`)]) {
    if (!handle) continue;
    try {
      const { rows: [row] } = await db.query('UPDATE users SET instructor_handle=COALESCE(instructor_handle,$2) WHERE id=$1 RETURNING instructor_handle AS handle', [userId, handle]);
      return row.handle;
    } catch (error) { if (error.code !== '23505') throw error; }
  }
  return '';
}

/** What anyone may read. There is a page once an admin has published a book of theirs; null before that. */
export async function publicInstructor(db, handle) {
  const { rows: [row] } = await db.query(
    `SELECT u.instructor_handle AS handle,u.display_name AS name,u.instructor_profile AS profile,(u.instructor_verified_at IS NOT NULL) AS verified FROM users u
     WHERE u.instructor_handle=$1 AND u.role='instructor' AND EXISTS(SELECT 1 FROM books b WHERE b.created_by=u.id AND b.status='published' AND b.draft_of IS NULL)`, [String(handle || '').toLowerCase()]);
  if (!row) return null;
  const { profile, ...rest } = row;
  return { ...rest, ...normalizeProfile(profile || {}) };
}

/** How a published book does, in every language together. The instructor's own visits do not count. */
export async function bookNumbers(db, bookId) {
  const { rows: [row] } = await db.query(
    `WITH ids AS (SELECT f.id,f.created_by FROM books b JOIN books f ON f.id=b.id OR (b.edition_group IS NOT NULL AND f.edition_group=b.edition_group) WHERE b.id=$1),
      seen AS (SELECT e.name,COALESCE(e.user_id::text,NULLIF(e.client_id,''),e.id::text) AS who FROM analytics_events e JOIN ids ON ids.id=e.book_id WHERE e.name IN ('course_view','preview_start') AND e.user_id IS DISTINCT FROM ids.created_by)
     SELECT (SELECT COUNT(DISTINCT who) FROM seen WHERE name='course_view')::int AS visitors,
      (SELECT COUNT(DISTINCT who) FROM seen WHERE name='preview_start')::int AS tried,
      (SELECT COUNT(DISTINCT s.user_id) FROM instructor_sales s JOIN ids ON ids.id=s.book_id)::int AS asked,
      (SELECT COUNT(DISTINCT x.user_id) FROM (SELECT p.user_id FROM purchases p JOIN ids ON ids.id=p.book_id UNION SELECT e.user_id FROM course_enrollments e JOIN ids ON ids.id=e.book_id) x)::int AS students,
      (SELECT COUNT(DISTINCT d.user_id) FROM (SELECT p.user_id,p.book_id FROM lesson_progress p JOIN ids ON ids.id=p.book_id WHERE p.completed_at IS NOT NULL GROUP BY p.user_id,p.book_id
        HAVING COUNT(*) >= (SELECT COUNT(*) FROM chapters c JOIN lessons l ON l.chapter_id=c.id WHERE c.book_id=p.book_id)) d)::int AS finished`, [bookId]);
  return row;
}

const NOTICES = {
  request: { title: 'A student wants “{book}”', body: '{student} pressed Buy. Answer them on WhatsApp.' },
  review: { title: 'New review of “{book}”', body: '{student} gave it {stars} out of 5. You can answer on the page of the book.' },
  member: { title: 'New student in “{room}”', body: '{student} joined your class.' },
  bookPublished: { title: 'Your book is live', body: '“{book}” is published. Send its link to your students.' },
  bookChanges: { title: 'Your book needs some changes', body: 'We read “{book}”. Our notes are in your Studio.' },
};
export function noticeText(kind, params, language) {
  const text = NOTICES[kind];
  return { title: translate(text.title, language, params), body: translate(text.body, language, params) };
}

/** Tells an instructor on their phone or browser, when they allowed notifications. Never throws. */
export const notifyInstructor = (db, userId, kind, params, url) =>
  pushToUsers(db, [userId], language => ({ ...noticeText(kind, { ...params, student: params.student || translate('A student', language) }, language), url, tag: `instructor-${kind}` }), { ttl: 24 * 3600 });
