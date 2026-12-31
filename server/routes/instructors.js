/**
 * Instructors' money. An instructor sees their own earnings; admins see every instructor's, and record
 * the transfers they make by hand. Course payments themselves always go to the store.
 */
import { pool } from '../../db/pool.js';
import { normalizePayout } from '../../src/commerce/instructor.js';
import { send, body, NOT_HANDLED } from '../lib/http.js';
import { requireAdmin, requireUser } from '../lib/auth.js';
import { instructorEarnings, instructorFees, instructorList } from '../lib/instructors.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function handleInstructorRoute(req, res, url) {
  if (req.method === 'GET' && url.pathname === '/api/instructor/earnings') {
    const user = await requireUser(req, res);
    if (!user) return;
    if (user.role !== 'instructor') return send(res, 403, { error: 'Only instructors have earnings.' });
    return send(res, 200, await instructorEarnings(pool, user.id));
  }

  if (!url.pathname.startsWith('/api/admin/instructors')) return NOT_HANDLED;
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  if (req.method === 'GET' && url.pathname === '/api/admin/instructors/fees') return send(res, 200, await instructorFees(pool));
  if (req.method === 'GET' && url.pathname === '/api/admin/instructors') return send(res, 200, await instructorList(pool));

  const one = url.pathname.match(/^\/api\/admin\/instructors\/([^/]+)$/);
  if (req.method === 'GET' && one) {
    if (!UUID.test(one[1])) return send(res, 404, { error: 'Instructor not found.' });
    const view = await instructorEarnings(pool, one[1]);
    return view ? send(res, 200, view) : send(res, 404, { error: 'Instructor not found.' });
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
