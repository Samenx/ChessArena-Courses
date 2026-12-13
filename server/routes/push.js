/**
 * Notifications: the public key browsers subscribe with, saving and removing a device, and the
 * daily-reminder setting. Returns NOT_HANDLED for other routes.
 */
import { pool } from '../../db/pool.js';
import { send, body, NOT_HANDLED } from '../lib/http.js';
import { requireUser } from '../lib/auth.js';
import { cleanTimeZone, pushKeys, validSubscription } from '../lib/push.js';

const settingsOf = async userId => {
  const { rows: [row] } = await pool.query(
    'SELECT u.daily_reminder AS daily, (SELECT COUNT(*)::int FROM push_subscriptions s WHERE s.user_id=u.id) AS devices FROM users u WHERE u.id=$1',
    [userId],
  );
  return { daily: Boolean(row?.daily), devices: row?.devices || 0 };
};

export async function handlePushRoute(req, res, url) {
  const { pathname } = url;
  if (!pathname.startsWith('/api/push/')) return NOT_HANDLED;

  if (req.method === 'GET' && pathname === '/api/push/key') {
    const { publicKey } = await pushKeys(pool);
    return send(res, 200, { publicKey });
  }

  if (req.method === 'GET' && pathname === '/api/push/settings') {
    const user = await requireUser(req, res); if (!user) return;
    return send(res, 200, await settingsOf(user.id));
  }

  if (req.method === 'PUT' && pathname === '/api/push/settings') {
    const user = await requireUser(req, res); if (!user) return;
    const data = await body(req, { max: 2_000 });
    if (typeof data.daily !== 'boolean') return send(res, 400, { error: 'Choose whether to get the daily reminder.' });
    await pool.query('UPDATE users SET daily_reminder=$2 WHERE id=$1', [user.id, data.daily]);
    return send(res, 200, await settingsOf(user.id));
  }

  // This device allowed notifications: keep where to send them (a device belongs to whoever signed in last).
  if (req.method === 'POST' && pathname === '/api/push/subscribe') {
    const user = await requireUser(req, res); if (!user) return;
    const data = await body(req, { max: 4_000 });
    const sub = validSubscription(data.subscription);
    if (!sub) return send(res, 400, { error: 'This device could not be set up for notifications.' });
    const zone = cleanTimeZone(req.headers['x-time-zone']);
    const language = data.language === 'ar' ? 'ar' : 'en';
    await pool.query(
      `INSERT INTO push_subscriptions(user_id,endpoint,p256dh,auth,time_zone,language) VALUES($1,$2,$3,$4,$5,$6)
       ON CONFLICT(endpoint) DO UPDATE SET user_id=EXCLUDED.user_id,p256dh=EXCLUDED.p256dh,auth=EXCLUDED.auth,time_zone=EXCLUDED.time_zone,language=EXCLUDED.language,updated_at=NOW()`,
      [user.id, sub.endpoint, sub.p256dh, sub.auth, zone, language],
    );
    // at most 10 devices per person: the oldest go
    await pool.query('DELETE FROM push_subscriptions WHERE user_id=$1 AND id NOT IN (SELECT id FROM push_subscriptions WHERE user_id=$1 ORDER BY updated_at DESC LIMIT 10)', [user.id]);
    if (typeof data.daily === 'boolean') await pool.query('UPDATE users SET daily_reminder=$2 WHERE id=$1', [user.id, data.daily]);
    return send(res, 200, await settingsOf(user.id));
  }

  // Signing out, or turning notifications off on this device.
  if (req.method === 'POST' && pathname === '/api/push/unsubscribe') {
    const user = await requireUser(req, res); if (!user) return;
    const data = await body(req, { max: 2_000 });
    await pool.query('DELETE FROM push_subscriptions WHERE user_id=$1 AND endpoint=$2', [user.id, String(data.endpoint || '')]);
    return send(res, 200, await settingsOf(user.id));
  }

  return NOT_HANDLED;
}
