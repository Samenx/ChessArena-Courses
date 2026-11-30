/**
 * The first administrator, from ADMIN_EMAIL and ADMIN_PASSWORD (at least 12 characters). Does nothing
 * once any admin exists, so the settings can (and should) be removed after the first start.
 * Returns 'created', 'exists', 'taken' (the email belongs to a non-admin account) or 'missing'.
 */
import { randomBytes, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);

export async function ensureInitialAdmin(database, env = process.env) {
  const { rows: admins } = await database.query("SELECT id FROM users WHERE role='admin' LIMIT 1");
  if (admins.length) return 'exists';
  const email = String(env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = env.ADMIN_PASSWORD || '';
  if (!email || password.length < 12) return 'missing';
  const existing = await database.query('SELECT id FROM users WHERE LOWER(email)=LOWER($1)', [email]);
  if (existing.rowCount) return 'taken';
  const salt = randomBytes(16).toString('hex');
  const hash = (await scrypt(password, salt, 64)).toString('hex');
  await database.query(`INSERT INTO users(display_name,email,password_salt,password_hash,role,email_verified_at)
    VALUES ('Chess Arena Admin',$1,$2,$3,'admin',NOW())`, [email, salt, hash]);
  return 'created';
}

export const ADMIN_MESSAGES = {
  created: 'Created the first administrator. Remove ADMIN_PASSWORD from the settings now.',
  taken: 'No administrator was created: ADMIN_EMAIL is already used by a non-admin account.',
  missing: 'No administrator exists yet. Set ADMIN_EMAIL and an ADMIN_PASSWORD of at least 12 characters, then restart.',
};
