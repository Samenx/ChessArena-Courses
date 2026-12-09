/**
 * Deleting your own account (Google Play requires it for apps with sign-up, and it is right for the
 * site too). Everything that belongs to the person goes with the account through the database's
 * ON DELETE rules: sessions, bots, games, progress, purchases, registrations and their events.
 * Orders and payment records stay for the books, without the person (user_id is set to NULL).
 */
import { timingSafeEqual } from 'node:crypto';
import { pool } from '../../db/pool.js';
import { send, body, NOT_HANDLED } from '../lib/http.js';
import { requireUser, scrypt } from '../lib/auth.js';
import { emailCancelled, eventsToCancel } from './chessEvents.js';

const CLEAR_SESSION = 'cbp_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0';

async function passwordMatches(row, password) {
  if (!password || !row.password_salt || !row.password_hash) return false;
  const candidate = await scrypt(password.slice(0, 200), row.password_salt, 64);
  const stored = Buffer.from(String(row.password_hash), 'hex');
  return stored.length === candidate.length && timingSafeEqual(stored, candidate);
}

export async function handleAccountRoute(req, res, url) {
  if (url.pathname !== '/api/account' || req.method !== 'DELETE') return NOT_HANDLED;
  const user = await requireUser(req, res); if (!user) return;
  if (user.role === 'admin') return send(res, 403, { error: 'Admin accounts cannot be deleted from the account page.' });
  const confirm = String((await body(req)).confirm || '');
  const { rows: [row] } = await pool.query('SELECT email,password_salt,password_hash,google_sub FROM users WHERE id=$1', [user.id]);
  if (!row) return send(res, 404, { error: 'This account no longer exists.' });
  // a password, or for people who sign in with Google, their email address typed out
  const typedEmail = Boolean(row.google_sub) && confirm.trim().toLowerCase() === String(row.email).toLowerCase();
  if (!typedEmail && !(await passwordMatches(row, confirm)))
    return send(res, 400, { error: row.google_sub ? 'Type your password, or the email address you sign in with.' : 'Your password is not correct.' });

  const client = await pool.connect();
  let notices = [];
  try {
    await client.query('BEGIN');
    notices = await eventsToCancel(user.id, client);
    await client.query('DELETE FROM users WHERE id=$1', [user.id]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(); }
  emailCancelled(notices).catch(error => console.error('Cancel emails failed:', error.message));
  return send(res, 200, { ok: true }, { 'set-cookie': CLEAR_SESSION });
}
