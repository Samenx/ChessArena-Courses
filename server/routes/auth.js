import { signInAllowed } from '../lib/security.js';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { pool } from '../../db/pool.js';
import { sendVerification, track } from '../features.js';
import { mailEnabled } from '../lib/mail.js';
import { send, body, NOT_HANDLED } from '../lib/http.js';
import { scrypt, sessionToken, digestToken, currentUser, issueSession } from '../lib/auth.js';

/** Sign up, sign in, session and health. Returns NOT_HANDLED when the request is for another route. */
export async function handleAuthRoute(req, res, url) {
  if (req.method === 'POST' && url.pathname === '/api/auth/signup') {
    const data = await body(req);
    const name = String(data.name || '').trim();
    const email = String(data.email || '')
      .trim()
      .toLowerCase();
    const password = String(data.password || '');
    if (name.length < 2 || name.length > 100)
      return send(res, 400, { error: 'Name must be between 2 and 100 characters.' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
      return send(res, 400, { error: 'Enter a valid email address.' });
    if (password.length < 8 || password.length > 200)
      return send(res, 400, { error: 'Password must be at least 8 characters.' });
    const taken = await pool.query('SELECT 1 FROM users WHERE LOWER(email)=$1', [email]);
    if (taken.rowCount) return send(res, 409, { error: 'An account with this email already exists. Sign in instead.' });
    const salt = randomBytes(16).toString('hex');
    const hash = (await scrypt(password, salt, 64)).toString('hex');
    const { rows } = await pool.query(
      'INSERT INTO users (display_name,email,password_salt,password_hash) VALUES ($1,$2,$3,$4) RETURNING id,display_name AS name,email,role,avatar',
      [name, email, salt, hash],
    );
    await issueSession(rows[0].id, res);
    await track(pool, 'signup_complete', { userId: rows[0].id, clientId: data.clientId });
    await sendVerification(pool, rows[0], data.language);
    return send(res, 201, { user: { ...rows[0], emailVerified: false } });
  }
  if (req.method === 'POST' && url.pathname === '/api/auth/signin') {
    const data = await body(req);
    const email = String(data.email || '')
        .trim()
        .toLowerCase(),
      password = String(data.password || '');
    if (!signInAllowed(req, email)) return send(res, 429, { error: 'Too many attempts. Please wait a moment and try again.' }, { 'retry-after': '900' });
    if (password.length > 200) return send(res, 401, { error: 'Email or password is incorrect.' });
    const { rows } = await pool.query(
      'SELECT id,display_name AS name,email,role,avatar,password_salt,password_hash,email_verified_at FROM users WHERE LOWER(email)=$1',
      [email],
    );
    if (!rows.length) return send(res, 401, { error: 'Email or password is incorrect.' });
    const candidate = Buffer.from(await scrypt(password, rows[0].password_salt, 64));
    const stored = Buffer.from(rows[0].password_hash, 'hex');
    if (candidate.length !== stored.length || !timingSafeEqual(candidate, stored))
      return send(res, 401, { error: 'Email or password is incorrect.' });
    const user = {
      id: rows[0].id,
      name: rows[0].name,
      email: rows[0].email,
      role: rows[0].role,
      avatar: rows[0].avatar,
      emailVerified: Boolean(rows[0].email_verified_at),
    };
    await issueSession(user.id, res);
    await track(pool, 'signin_complete', { userId: user.id, clientId: data.clientId });
    return send(res, 200, { user });
  }
  if (req.method === 'GET' && url.pathname === '/api/auth/me') {
    const user = await currentUser(req);
    if (!user) return send(res, 401, { error: 'Sign in required.' });
    const { rows } = await pool.query('SELECT email_verified_at IS NOT NULL AS verified FROM users WHERE id=$1', [user.id]);
    return send(res, 200, { user: { ...user, emailVerified: Boolean(rows[0]?.verified) }, mailEnabled: mailEnabled() });
  }
  if (req.method === 'POST' && url.pathname === '/api/auth/signout') {
    const token = sessionToken(req);
    if (token) await pool.query('DELETE FROM user_sessions WHERE token_hash=$1', [digestToken(token)]);
    return send(res, 200, { ok: true }, { 'set-cookie': 'cbp_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' });
  }
  if (req.method === 'GET' && url.pathname === '/api/health') {
    await pool.query('SELECT 1');
    return send(res, 200, { ok: true, database: 'connected' });
  }
  return NOT_HANDLED;
}
