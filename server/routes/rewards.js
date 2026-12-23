/*
 * Course-finish vouchers.
 *  - GET    /api/vouchers               the signed-in learner's vouchers (owed ones are issued first)
 *  - GET    /api/admin/rewards          every course reward, with how many vouchers were earned and used
 *  - POST   /api/admin/rewards          set a reward on a course
 *  - PATCH  /api/admin/rewards/:id      change it (vouchers already earned keep their terms)
 *  - DELETE /api/admin/rewards/:id      stop it (vouchers already earned still work)
 */
import { pool } from '../../db/pool.js';
import { send, body, NOT_HANDLED } from '../lib/http.js';
import { currentUser, requireAdmin } from '../lib/auth.js';
import { normalizeRewardInput } from '../../src/commerce/promo.js';
import { issueOwedVouchers, vouchersOf } from '../lib/rewards.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REWARD_COLUMNS = `r.id,r.book_id AS "bookId",b.title AS "bookTitle",r.discount_type AS type,r.discount_value::float AS value,
  r.target_book_id AS "targetBookId",(SELECT t.title FROM books t WHERE t.id=r.target_book_id) AS "targetTitle",r.one_book AS "oneBook",
  r.valid_days AS "validDays",r.active,r.created_at AS "createdAt",
  (SELECT COUNT(*) FROM promo_codes p WHERE p.reward_id=r.id)::int AS earned,
  (SELECT COUNT(*) FROM promo_codes p JOIN promo_redemptions x ON x.promo_id=p.id WHERE p.reward_id=r.id)::int AS used`;
const oneReward = id => pool.query(`SELECT ${REWARD_COLUMNS} FROM course_rewards r JOIN books b ON b.id=r.book_id WHERE r.id=$1`, [id]).then(r => r.rows[0]);

/** Why this reward cannot be saved, or ''. A course (in any language) holds one reward. */
async function rewardProblem(reward, id = null) {
  const { rowCount } = await pool.query('SELECT 1 FROM books WHERE id=$1', [reward.bookId]);
  if (!rowCount) return 'That course no longer exists.';
  if (reward.targetBookId && !(await pool.query('SELECT 1 FROM books WHERE id=$1', [reward.targetBookId])).rowCount) return 'The course the voucher is for no longer exists.';
  const taken = await pool.query(
    `SELECT 1 FROM course_rewards r JOIN books b ON b.id=$1
     WHERE (r.book_id=b.id OR (b.edition_group IS NOT NULL AND r.book_id IN (SELECT f.id FROM books f WHERE f.edition_group=b.edition_group)))
       AND ($2::uuid IS NULL OR r.id<>$2::uuid)`, [reward.bookId, id]);
  return taken.rowCount ? 'This course already gives a voucher. Edit that one instead.' : '';
}

export async function handleRewardRoute(req, res, url) {
  const { pathname } = url, method = req.method;
  if (method === 'GET' && pathname === '/api/vouchers') {
    const user = await currentUser(req);
    if (!user) return send(res, 200, []);
    try { await issueOwedVouchers(pool, user.id); } catch (error) { console.error('Owed vouchers not issued:', error.message); }
    return send(res, 200, await vouchersOf(pool, user.id));
  }
  if (!pathname.startsWith('/api/admin/rewards')) return NOT_HANDLED;
  if (!(await requireAdmin(req, res))) return;
  if (method === 'GET' && pathname === '/api/admin/rewards') {
    const { rows } = await pool.query(`SELECT ${REWARD_COLUMNS} FROM course_rewards r JOIN books b ON b.id=r.book_id ORDER BY r.created_at DESC`);
    return send(res, 200, rows);
  }
  if (method === 'POST' && pathname === '/api/admin/rewards') {
    let reward; try { reward = normalizeRewardInput(await body(req)); } catch (error) { return send(res, 400, { error: error.message }); }
    const problem = await rewardProblem(reward);
    if (problem) return send(res, 409, { error: problem });
    const { rows: [row] } = await pool.query(
      'INSERT INTO course_rewards(book_id,discount_type,discount_value,target_book_id,one_book,valid_days,active) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',
      [reward.bookId, reward.type, reward.value, reward.targetBookId, reward.oneBook, reward.validDays, reward.active]);
    return send(res, 201, await oneReward(row.id));
  }
  const m = pathname.match(/^\/api\/admin\/rewards\/([^/]+)$/);
  if (!m || !['PATCH', 'DELETE'].includes(method)) return send(res, 404, { error: 'Not found.' });
  if (!UUID.test(m[1])) return send(res, 404, { error: 'Voucher not found.' });
  if (method === 'DELETE') {
    const result = await pool.query('DELETE FROM course_rewards WHERE id=$1', [m[1]]);
    return result.rowCount ? send(res, 200, { ok: true }) : send(res, 404, { error: 'Voucher not found.' });
  }
  let reward; try { reward = normalizeRewardInput(await body(req)); } catch (error) { return send(res, 400, { error: error.message }); }
  const problem = await rewardProblem(reward, m[1]);
  if (problem) return send(res, 409, { error: problem });
  const result = await pool.query(
    'UPDATE course_rewards SET book_id=$2,discount_type=$3,discount_value=$4,target_book_id=$5,one_book=$6,valid_days=$7,active=$8 WHERE id=$1',
    [m[1], reward.bookId, reward.type, reward.value, reward.targetBookId, reward.oneBook, reward.validDays, reward.active]);
  return result.rowCount ? send(res, 200, await oneReward(m[1])) : send(res, 404, { error: 'Voucher not found.' });
}
