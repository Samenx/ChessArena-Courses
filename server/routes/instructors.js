/**
 * Instructors' money. An instructor sees their own earnings; admins see every instructor's, and record
 * the transfers they make by hand. Course payments themselves always go to the store.
 */
import { pool } from '../../db/pool.js';
import { normalizePayout } from '../../src/commerce/instructor.js';
import { send, body, NOT_HANDLED } from '../lib/http.js';
import { requireAdmin, requireBookManager, requireUser } from '../lib/auth.js';
import { booksList } from '../lib/catalog.js';
import { bookReviews, emailAdminsNewInstructor, instructorEarnings, instructorFees, instructorList } from '../lib/instructors.js';
import { mailEnabled } from '../lib/mail.js';
import { bookNumbers, ensureHandle, publicInstructor } from '../lib/instructorPage.js';
import { track } from '../features.js';
import { normalizeHandle, normalizeProfile } from '../../src/commerce/teaching.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function handleInstructorRoute(req, res, url) {
  if (req.method === 'GET' && url.pathname === '/api/instructor/earnings') {
    const user = await requireUser(req, res);
    if (!user) return;
    if (user.role !== 'instructor') return send(res, 403, { error: 'Only instructors have earnings.' });
    return send(res, 200, await instructorEarnings(pool, user.id));
  }

  // a student starts teaching, at once: everything they write stays a draft until an admin publishes it
  if (req.method === 'POST' && url.pathname === '/api/instructor/start') {
    const user = await requireUser(req, res);
    if (!user) return;
    if (user.role !== 'student') return send(res, 200, { user });
    if ((await body(req)).agree !== true) return send(res, 400, { error: 'Accept the instructor terms first.' });
    const { rows: [row] } = await pool.query('SELECT email_verified_at,instructor_blocked_at FROM users WHERE id=$1', [user.id]);
    if (row?.instructor_blocked_at) return send(res, 403, { error: 'Your account cannot teach at the moment. Write to us from the Help page.' });
    // without email nobody can confirm an address (a local copy of the site)
    if (!row?.email_verified_at && mailEnabled()) return send(res, 403, { error: 'Confirm your email address first.', needsEmail: true });
    const { rowCount } = await pool.query(
      "UPDATE users SET role='instructor',instructor_terms_at=NOW() WHERE id=$1 AND role='student' AND instructor_blocked_at IS NULL", [user.id]);
    if (rowCount) {
      await ensureHandle(pool, user.id);
      await track(pool, 'instructor_start', { userId: user.id });
      emailAdminsNewInstructor(pool, { name: user.name });
    }
    return send(res, 200, { user: { ...user, role: 'instructor' } });
  }

  if (['GET', 'PUT'].includes(req.method) && url.pathname === '/api/instructor/profile') {
    const user = await requireUser(req, res);
    if (!user) return;
    if (user.role !== 'instructor') return send(res, 403, { error: 'Only instructors can do this.' });
    if (req.method === 'PUT') {
      let profile, handle;
      const data = await body(req);
      try { profile = normalizeProfile(data); handle = data.handle === undefined ? null : normalizeHandle(data.handle); } catch (error) { return send(res, 400, { error: error.message }); }
      try {
        await pool.query('UPDATE users SET instructor_profile=$2::jsonb,instructor_handle=COALESCE($3,instructor_handle) WHERE id=$1', [user.id, JSON.stringify(profile), handle]);
      } catch (error) {
        if (error.code === '23505') return send(res, 409, { error: 'Another instructor has this address. Choose a different one.' });
        throw error;
      }
      // drafts that say nothing about their author yet
      if (profile.bio) await pool.query("UPDATE books SET author_bio=$2 WHERE created_by=$1 AND status='draft' AND COALESCE(author_bio,'')=''", [user.id, profile.bio]);
    }
    const handle = await ensureHandle(pool, user.id);
    const { rows: [row] } = await pool.query('SELECT instructor_profile AS profile,(instructor_verified_at IS NOT NULL) AS verified FROM users WHERE id=$1', [user.id]);
    return send(res, 200, { ...normalizeProfile(row.profile), handle, verified: row.verified, live: Boolean(await publicInstructor(pool, handle)) });
  }

  const page = url.pathname.match(/^\/api\/instructors\/([^/]+)$/);
  if (req.method === 'GET' && page) {
    const found = await publicInstructor(pool, page[1]);
    return found ? send(res, 200, found) : send(res, 404, { error: 'Instructor not found.' });
  }
  const numbers = url.pathname.match(/^\/api\/books\/([^/]+)\/numbers$/);
  if (req.method === 'GET' && numbers) {
    const id = decodeURIComponent(numbers[1]);
    return await requireBookManager(req, res, id) ? send(res, 200, await bookNumbers(pool, id)) : undefined;
  }

  const queue = url.pathname === '/api/admin/book-reviews' && req.method === 'GET';
  if (!queue && !url.pathname.startsWith('/api/admin/instructors')) return NOT_HANDLED;
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  if (queue) return send(res, 200, await bookReviews(pool, await booksList(true, '', admin.id, true)));
  if (req.method === 'GET' && url.pathname === '/api/admin/instructors/fees') return send(res, 200, await instructorFees(pool));
  if (req.method === 'GET' && url.pathname === '/api/admin/instructors') return send(res, 200, await instructorList(pool));

  const one = url.pathname.match(/^\/api\/admin\/instructors\/([^/]+)$/);
  if (req.method === 'GET' && one) {
    if (!UUID.test(one[1])) return send(res, 404, { error: 'Instructor not found.' });
    const view = await instructorEarnings(pool, one[1]);
    return view ? send(res, 200, view) : send(res, 404, { error: 'Instructor not found.' });
  }

  // the mark next to their name: an admin knows who they are
  if (req.method === 'PATCH' && one) {
    const { verified } = await body(req);
    if (typeof verified !== 'boolean') return send(res, 400, { error: 'Verified must be true or false.' });
    const { rowCount } = UUID.test(one[1]) ? await pool.query(`UPDATE users SET instructor_verified_at=${verified ? 'COALESCE(instructor_verified_at,NOW())' : 'NULL'} WHERE id=$1 AND role='instructor'`, [one[1]]) : { rowCount: 0 };
    return rowCount ? send(res, 200, await instructorList(pool)) : send(res, 404, { error: 'Instructor not found.' });
  }

  const payouts = url.pathname.match(/^\/api\/admin\/instructors\/([^/]+)\/payouts$/);
  if (req.method === 'POST' && payouts) {
    if (!UUID.test(payouts[1])) return send(res, 404, { error: 'Instructor not found.' });
    let payout;
    try { payout = normalizePayout(await body(req)); } catch (error) { return send(res, 400, { error: error.message }); }
    const { rowCount } = await pool.query('SELECT 1 FROM users WHERE id=$1', [payouts[1]]);
    if (!rowCount) return send(res, 404, { error: 'Instructor not found.' });
    await pool.query('INSERT INTO instructor_payouts(instructor_id,amount,currency,note,paid_by) VALUES($1,$2,$3,$4,$5)',
      [payouts[1], payout.amount, payout.currency, payout.note, admin.id]);
    return send(res, 201, await instructorEarnings(pool, payouts[1]));
  }

  // undo a transfer recorded by mistake
  const payout = url.pathname.match(/^\/api\/admin\/instructors\/([^/]+)\/payouts\/([^/]+)$/);
  if (req.method === 'DELETE' && payout) {
    if (!UUID.test(payout[1]) || !UUID.test(payout[2])) return send(res, 404, { error: 'Transfer not found.' });
    const { rowCount } = await pool.query('DELETE FROM instructor_payouts WHERE id=$1 AND instructor_id=$2', [payout[2], payout[1]]);
    if (!rowCount) return send(res, 404, { error: 'Transfer not found.' });
    return send(res, 200, await instructorEarnings(pool, payout[1]));
  }
  return send(res, 404, { error: 'Not found.' });
}
