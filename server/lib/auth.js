import { createHash, randomBytes, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';
import { pool } from '../../db/pool.js';
import { canManageCourse } from '../../src/courses/authorization.js';
import { send } from './http.js';

export const scrypt = promisify(scryptCallback);
export function sessionToken(req) {
  const raw = req.headers.cookie || '';
  const value = raw
    .split(';')
    .map(part => part.trim())
    .find(part => part.startsWith('cbp_session='))
    ?.slice('cbp_session='.length);
  return value ? decodeURIComponent(value) : '';
}
export function digestToken(token) {
  return createHash('sha256').update(token).digest('hex');
}
export async function currentUser(req) {
  const token = sessionToken(req);
  if (!token) return null;
  const { rows } = await pool.query(
    'SELECT u.id,u.display_name AS name,u.email,u.role,u.avatar FROM user_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>NOW()',
    [digestToken(token)],
  );
  return rows[0] || null;
}
export async function requireUser(req, res) {
  const user = await currentUser(req);
  if (!user) send(res, 401, { error: 'Sign in required.' });
  return user;
}
export async function requireAdmin(req, res) {
  const user = await requireUser(req, res);
  if (user && user.role !== 'admin') send(res, 403, { error: 'Admin access required.' });
  return user?.role === 'admin' ? user : null;
}
/** Admins and instructors: people who write books in the Studio. */
export async function requireCourseManager(req, res) {
  const user = await currentUser(req);
  if (!user) return send(res, 401, { error: 'Sign in required.' });
  if (!['admin', 'instructor'].includes(user.role)) return send(res, 403, { error: 'Admin access required.' });
  return user;
}
export async function requireBookManager(req, res, bookId) {
  const user = await requireCourseManager(req, res);
  if (!user) return null;
  if (user.role === 'admin') return user;
  const { rows } = await pool.query('SELECT created_by FROM books WHERE id=$1', [bookId]);
  if (!rows.length) {
    send(res, 404, { error: 'Course not found.' });
    return null;
  }
  if (!canManageCourse(user, rows[0].created_by)) {
    send(res, 403, { error: 'You can only manage courses you created.' });
    return null;
  }
  return user;
}
/** As requireBookManager, for changing the book itself: an instructor changes a published book in its private copy. */
export async function requireBookEditor(req, res, bookId) {
  const user = await requireBookManager(req, res, bookId);
  if (!user || user.role === 'admin') return user;
  if (!(await pool.query("SELECT 1 FROM books WHERE id=$1 AND status='published'", [bookId])).rowCount) return user;
  send(res, 409, { error: 'This book is published. Press Edit to change a private copy, then update the book.' });
  return null;
}
export async function issueSession(userId, res) {
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  await pool.query('INSERT INTO user_sessions (user_id,token_hash,expires_at) VALUES ($1,$2,$3)', [
    userId,
    digestToken(token),
    expires,
  ]);
  const secure = process.env.COOKIE_SECURE === 'true' ? '; Secure' : '';
  res.setHeader(
    'set-cookie',
    `cbp_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000${secure}`,
  );
}
