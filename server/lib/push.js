/**
 * Web Push: notifications on phones (the Android app shows them as its own) and in browsers.
 * Keys: VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY when set, otherwise made once and kept in app_settings,
 * so nothing has to be configured. Sending is injectable for tests (setPushTransport).
 */
import webpush from 'web-push';
import { translate } from '../../src/i18n.arabic.js';

let keysPromise = null;

/** { publicKey, privateKey } for signing pushes. */
export function pushKeys(db, env = process.env) {
  if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) return Promise.resolve({ publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY });
  return (keysPromise ||= (async () => {
    const read = async () => (await db.query("SELECT value FROM app_settings WHERE key='push_keys'")).rows[0]?.value;
    const saved = await read();
    if (saved?.publicKey && saved?.privateKey) return saved;
    const fresh = webpush.generateVAPIDKeys();
    // two servers starting together: the first one's keys win
    await db.query("INSERT INTO app_settings(key,value) VALUES('push_keys',$1::jsonb) ON CONFLICT(key) DO NOTHING", [JSON.stringify(fresh)]);
    return read();
  })().catch(error => { keysPromise = null; throw error; }));
}

/** Who sent the push, for the push services: the site's address, or a mail address. */
export function pushSubject(env = process.env) {
  const url = String(env.APP_URL || '').trim().replace(/\/+$/, '');
  if (/^https:\/\//.test(url)) return url;
  const mail = String(env.MAIL_FROM || env.SMTP_FROM || '').match(/[^\s<>]+@[^\s<>]+/)?.[0];
  return `mailto:${mail || 'support@chessarenas.games'}`;
}

// Only the browsers' own push services: a subscription can never make the server call anything else.
const PUSH_HOSTS = [/(^|\.)fcm\.googleapis\.com$/, /(^|\.)android\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];
const KEY = /^[A-Za-z0-9_-]+={0,2}$/;

/** A browser's PushSubscription.toJSON(), checked: { endpoint, p256dh, auth } or null. */
export function validSubscription(input) {
  const endpoint = String(input?.endpoint || '');
  const p256dh = String(input?.keys?.p256dh || '');
  const auth = String(input?.keys?.auth || '');
  if (endpoint.length > 1000 || !KEY.test(p256dh) || p256dh.length < 80 || p256dh.length > 100 || !KEY.test(auth) || auth.length < 16 || auth.length > 32) return null;
  let url;
  try { url = new URL(endpoint); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !PUSH_HOSTS.some(host => host.test(url.hostname))) return null;
  return { endpoint: url.href, p256dh, auth };
}

/** A valid IANA time zone, or UTC. */
export function cleanTimeZone(zone) {
  const value = String(zone || '');
  if (!value || value.length > 64) return 'UTC';
  try { new Intl.DateTimeFormat('en', { timeZone: value }); return value; } catch { return 'UTC'; }
}

let transport = (subscription, payload, options) => webpush.sendNotification(subscription, payload, options);
/** Tests replace the network call: fn(subscription, payloadText, options) → Promise. */
export function setPushTransport(fn) { transport = fn; }

/**
 * Sends a notification to every device of the given users. `message(language)` gives
 * { title, body, url, tag } in that device's language. Devices the push service no longer knows
 * are forgotten. Never throws; returns how many devices accepted it.
 */
export async function pushToUsers(db, userIds, message, { ttl = 6 * 3600 } = {}) {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!ids.length) return 0;
  let sent = 0;
  try {
    const keys = await pushKeys(db);
    const { rows } = await db.query('SELECT id,endpoint,p256dh,auth,language FROM push_subscriptions WHERE user_id = ANY($1::uuid[])', [ids]);
    await Promise.all(rows.map(async row => {
      const payload = JSON.stringify(message(row.language === 'ar' ? 'ar' : 'en'));
      try {
        await transport({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, payload, {
          vapidDetails: { subject: pushSubject(), publicKey: keys.publicKey, privateKey: keys.privateKey },
          TTL: ttl,
          timeout: 10_000,
        });
        sent += 1;
      } catch (error) {
        if ([404, 410].includes(error?.statusCode)) await db.query('DELETE FROM push_subscriptions WHERE id=$1', [row.id]).catch(() => {});
        else console.error('A notification could not be sent:', error?.statusCode || '', error?.body || error?.message || error);
      }
    }));
  } catch (error) {
    console.error('Notifications could not be sent:', error.message);
  }
  return sent;
}

/** "{name} is ready to play." to the bot's owner and everyone it is shared with. */
export async function notifyBotReady(db, botId) {
  try {
    const { rows: [bot] } = await db.query('SELECT id,name,owner_id FROM bots WHERE id=$1', [botId]);
    if (!bot) return 0;
    const { rows } = await db.query('SELECT user_id FROM bot_access WHERE bot_id=$1', [botId]);
    return await pushToUsers(db, [bot.owner_id, ...rows.map(r => r.user_id)], language => ({
      title: translate('{name} is ready to play.', language, { name: bot.name }),
      body: translate('Open it and play your first game.', language),
      url: '/bots',
      tag: `bot-ready-${bot.id}`,
      skipIfOpen: true,
    }), { ttl: 24 * 3600 });
  } catch (error) {
    console.error('Bot-ready notification failed:', error.message);
    return 0;
  }
}
