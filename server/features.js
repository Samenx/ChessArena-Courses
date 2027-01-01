/*
 * Learner and admin features: completion badges, promo codes, analytics, help & account recovery,
 * study notes and bookmarks, and Google sign-in. `handleFeatureRoute` returns true when it answered.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { badgeStatus } from '../src/courses/badge.js';
import { applyPromo, describePromo, eligibleItems, normalizePromoCode, normalizePromoInput, ownerProblem, promoForCourses, promoProblem } from '../src/commerce/promo.js';
import { normalizeCurrency } from '../src/commerce/money.js';
import { normalizeAvatar } from '../src/ui/avatar.js';
import { appUrl, composeEmail, mailEnabled, sendMail } from './lib/mail.js';
import { createOrder, fulfilOrder, paymentSettings } from './lib/orders.js';
import { findPromo, lockUser, promoUsed } from './lib/promos.js';
import { ownsAny } from './lib/cart.js';
import { instructorSoldSql } from './lib/instructorSales.js';
import { whatsappLink } from '../src/commerce/whatsapp.js';
import { premiumOpensSql } from './lib/catalog.js';

export const EVENT_NAMES = new Set([
  'visit', 'signup_view', 'signup_complete', 'signin_complete', 'onboarding_pick', 'search',
  'course_view', 'preview_start', 'add_to_cart', 'enroll', 'cart_view', 'checkout_start', 'purchase',
  'lesson_start', 'lesson_complete', 'course_complete', 'badge_earned', 'voucher_earned',
  'exercise_wrong', 'exercise_skip', 'hint_used', 'help_open', 'problem_report', 'practice_open',
  'teach_open', 'teach_play', 'teach_try', 'instructor_start', 'app_open', 'elodle_share', 'rate_prompt', 'rate_click', 'share_result', 'road_open', 'puzzles_open',
]);
/** The ones a browser reports itself. The server records the rest when they really happen: sales and sign-ups cannot be made up. */
export const BROWSER_EVENTS = new Set([
  'visit', 'signup_view', 'onboarding_pick', 'search', 'course_view', 'preview_start', 'add_to_cart', 'cart_view', 'checkout_start',
  'lesson_start', 'exercise_wrong', 'exercise_skip', 'hint_used', 'help_open', 'practice_open',
  'teach_open', 'teach_play', 'teach_try', 'app_open', 'elodle_share', 'rate_prompt', 'rate_click', 'share_result', 'road_open', 'puzzles_open',
]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BADGE_COLUMNS = `id,book_id AS "bookId",learner_name AS "learnerName",book_title AS "bookTitle",quiz_score AS "quizScore",issued_at AS "issuedAt",badge_name AS "badgeName",badge_color AS "badgeColor"`;
const hash = value => createHash('sha256').update(value).digest('hex');
const sameHex = (a, b) => { const x = Buffer.from(a, 'hex'), y = Buffer.from(String(b), 'hex'); return x.length === y.length && timingSafeEqual(x, y); };
export async function brandName(database) {
  try {
    const { rows } = await database.query("SELECT value FROM app_settings WHERE key='brand'");
    return rows[0]?.value?.name || 'Chess Arena';
  } catch { return 'Chess Arena'; }
}
/** Emails a link that confirms the account's address. Does nothing when email is not configured. */
export async function sendVerification(database, user, language = 'en') {
  if (!mailEnabled()) return false;
  const token = randomBytes(32).toString('base64url');
  await database.query(`INSERT INTO email_verifications(token_hash,user_id,expires_at) VALUES($1,$2,NOW() + INTERVAL '3 days')`, [hash(token), user.id]);
  const mail = composeEmail('verify', { link: `${appUrl()}/?verify=${token}`, name: user.name, language, brand: await brandName(database) });
  try { return await sendMail({ to: user.email, ...mail }); } catch (error) { console.error('Verification email failed:', error.message); return false; }
}
const clip = (value, max) => String(value ?? '').trim().slice(0, max);

/** Record an analytics event. Never throws: analytics must not break the action that caused it. */
export async function track(pool, name, { userId = null, clientId = '', bookId = null, lessonId = null, stepId = null } = {}) {
  if (!EVENT_NAMES.has(name)) return;
  try {
    await pool.query(
      `INSERT INTO analytics_events(name,user_id,client_id,book_id,lesson_id,step_id)
       SELECT $1,$2,$3,(SELECT id FROM books WHERE id=$4),(SELECT id FROM lessons WHERE id=$5::uuid),$6`,
      [name, userId, clip(clientId, 100), bookId, lessonId && UUID.test(lessonId) ? lessonId : null, stepId ? clip(stepId, 120) : null],
    );
  } catch (error) { console.error('Analytics event not stored:', error.message); }
}

/**
 * Issue the completion badge when the learner now qualifies. Runs inside the caller's transaction.
 * Returns the new badge, or null when nothing was issued.
 */
export async function awardBadgeIfEarned(client, userId, bookId) {
  const { rows: lessons } = await client.query(
    'SELECT l.id,l.content FROM chapters c JOIN lessons l ON l.chapter_id=c.id WHERE c.book_id=$1 ORDER BY c.position,l.position', [bookId]);
  const { rows: progress } = await client.query(
    'SELECT lesson_id,completed_at,completed_exercises FROM lesson_progress WHERE user_id=$1 AND book_id=$2', [userId, bookId]);
  const { rows: [book] } = await client.query('SELECT badge FROM books WHERE id=$1', [bookId]);
  if (!book?.badge) return null; // this book has no completion badge
  const status = badgeStatus(
    lessons.map(lesson => ({ id: lesson.id, blocks: Array.isArray(lesson.content) ? lesson.content : [] })),
    {
      completedLessonIds: progress.filter(row => row.completed_at).map(row => row.lesson_id),
      lessonExercises: Object.fromEntries(progress.map(row => [row.lesson_id, row.completed_exercises || []])),
    },
    book.badge,
  );
  if (!status.eligible) return null;
  const { rows } = await client.query(
    `INSERT INTO course_badges(user_id,book_id,learner_name,book_title,quiz_score,badge_name,badge_color)
     SELECT u.id,b.id,u.display_name,b.title,$3,$4,$5 FROM users u, books b WHERE u.id=$1 AND b.id=$2
     ON CONFLICT(user_id,book_id) DO NOTHING
     RETURNING ${BADGE_COLUMNS}`,
    [userId, bookId, status.quizScore, String(book.badge.name || '').slice(0, 60), String(book.badge.color || '')],
  );
  return rows[0] || null;
}

export async function cartSubtotal(pool, key) {
  const { rows } = await pool.query(`SELECT b.id,b.title,b.price FROM cart_items ci JOIN books b ON b.id=ci.book_id WHERE ci.client_key=$1 AND b.status='published' AND b.price>0 AND NOT ${instructorSoldSql('b')} ORDER BY ci.created_at`, [key]);
  return { items: rows, subtotal: rows.reduce((sum, row) => sum + Number(row.price), 0) };
}

export async function siteCurrency(db) {
  const { rows } = await db.query("SELECT value FROM app_settings WHERE key='currency'");
  try { return normalizeCurrency(rows[0]?.value); } catch { return normalizeCurrency(null); }
}


export const PROMO_COLUMNS = `id,code,discount_type AS type,discount_value::float AS value,expires_at AS "expiresAt",max_uses AS "maxUses",used_count AS "usedCount",active,created_at AS "createdAt",book_id AS "bookId",(SELECT b.title FROM books b WHERE b.id=promo_codes.book_id) AS "bookTitle",applies_to AS "appliesTo",sub_tier AS "subTier",one_book AS "oneBook"`;

/**
 * The part of the cart a promo may discount. A code limited to one course covers that course in
 * any language edition; if none of it is in the cart the code is declined.
 */
export async function promoTarget(db, promo, items) {
  if (promo.createdBy) return { error: 'This code is from an instructor. Use it on the page of their book.' };
  if (!promoForCourses(promo)) return { error: 'This promo code is for chess bot subscriptions. It cannot be used on courses.' };
  if (!promo.bookId) {
    const matching = eligibleItems(items, promo); // the whole cart, or its most expensive course
    return { eligible: matching.reduce((sum, row) => sum + Number(row.price), 0), ids: matching.map(row => row.id) };
  }
  const { rows } = await db.query(
    'SELECT id FROM books WHERE id=$1 OR (edition_group IS NOT NULL AND edition_group=(SELECT edition_group FROM books WHERE id=$1))', [promo.bookId]);
  const matching = eligibleItems(items, promo, rows.map(row => row.id));
  if (!matching.length) return { error: `This promo code only works for “${promo.bookTitle || 'another course'}”. It cannot be used on the courses in your cart.` };
  return { eligible: matching.reduce((sum, row) => sum + Number(row.price), 0), ids: matching.map(row => row.id) };
}

async function promoBookError(db, bookId) {
  if (!bookId) return '';
  const { rowCount } = await db.query('SELECT 1 FROM books WHERE id=$1', [bookId]);
  return rowCount ? '' : 'The selected course no longer exists.';
}

function googleConfig(req) {
  const clientId = process.env.GOOGLE_CLIENT_ID, secret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri = googleRedirectUri(req);
  if (!clientId || !secret || !redirectUri) return null;
  return { clientId, secret, redirectUri };
}
/**
 * Where Google sends the user back. A fixed address (GOOGLE_REDIRECT_URI, else APP_URL) wins, because
 * request headers can be forged. Headers are used only outside production, for local development.
 */
export function googleRedirectUri(req, env = process.env) {
  if (env.GOOGLE_REDIRECT_URI) return env.GOOGLE_REDIRECT_URI;
  if (env.APP_URL) return `${env.APP_URL.replace(/\/+$/, '')}/api/auth/google/callback`;
  if (env.NODE_ENV === 'production') return null;
  const proto = req.headers['x-forwarded-proto'] || (env.COOKIE_SECURE === 'true' ? 'https' : 'http');
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  return `${proto}://${host}/api/auth/google/callback`;
}
export const googleEnabled = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

function cookie(req, name) {
  const raw = req.headers.cookie || '';
  const value = raw.split(';').map(part => part.trim()).find(part => part.startsWith(`${name}=`))?.slice(name.length + 1);
  return value ? decodeURIComponent(value) : '';
}
function redirect(res, location, headers = {}) { res.writeHead(302, { location, 'cache-control': 'no-store', ...headers }); res.end(); }

export async function handleFeatureRoute(req, res, url, ctx) {
  const { pool, send, body, currentUser, requireUser, requireAdmin, issueSession, scrypt, userCartKey } = ctx;
  const { pathname } = url;
  const method = req.method;
  let m;

  // ---------------------------------------------------------------- analytics
  if (method === 'POST' && pathname === '/api/events') {
    const data = await body(req);
    if (!BROWSER_EVENTS.has(data.name)) { send(res, 400, { error: 'Unknown event.' }); return true; }
    const user = await currentUser(req);
    await track(pool, data.name, { userId: user?.id || null, clientId: data.clientId, bookId: typeof data.bookId === 'string' ? data.bookId : null, lessonId: typeof data.lessonId === 'string' ? data.lessonId : null, stepId: data.stepId ? String(data.stepId) : null });
    send(res, 202, { ok: true });
    return true;
  }
  if (method === 'GET' && pathname === '/api/admin/analytics') {
    if (!await requireAdmin(req, res)) return true;
    const days = Math.min(365, Math.max(1, Number(url.searchParams.get('days')) || 30));
    const since = `NOW() - make_interval(days => ${days})`;
    const visitor = (a = '') => `COALESCE(${a}user_id::text, NULLIF(${a}client_id,''), ${a}id::text)`;
    const { rows: funnelRows } = await pool.query(
      `SELECT name, COUNT(DISTINCT ${visitor()})::int AS people, COUNT(*)::int AS events FROM analytics_events WHERE created_at > ${since} GROUP BY name`);
    const funnel = Object.fromEntries(funnelRows.map(row => [row.name, { people: row.people, events: row.events }]));
    const { rows: courses } = await pool.query(
      `SELECT b.id,b.title,b.status,b.language,
        (SELECT COUNT(DISTINCT ${visitor('e.')}) FROM analytics_events e WHERE e.book_id=b.id AND e.name='course_view' AND e.created_at > ${since})::int AS views,
        (SELECT COUNT(DISTINCT ${visitor('e.')}) FROM analytics_events e WHERE e.book_id=b.id AND e.name='preview_start' AND e.created_at > ${since})::int AS previews,
        ((SELECT COUNT(*) FROM course_enrollments ce WHERE ce.book_id=b.id) + (SELECT COUNT(*) FROM purchases p WHERE p.book_id=b.id))::int AS learners,
        (SELECT COUNT(*) FROM course_progress cp WHERE cp.book_id=b.id)::int AS started,
        (SELECT COUNT(*) FROM course_progress cp WHERE cp.book_id=b.id AND cp.progress=100)::int AS completed,
        (SELECT COALESCE(ROUND(AVG(cp.progress)),0) FROM course_progress cp WHERE cp.book_id=b.id)::int AS avg_progress,
        (SELECT COUNT(*) FROM course_badges cb WHERE cb.book_id=b.id)::int AS badges,
        (SELECT COUNT(*) FROM analytics_events e WHERE e.book_id=b.id AND e.name='exercise_wrong' AND e.created_at > ${since})::int AS wrong_moves
       FROM books b WHERE b.status <> 'archived' AND b.draft_of IS NULL ORDER BY b.created_at`);
    const { rows: stops } = await pool.query(
      `SELECT cp.book_id AS "bookId", l.title AS lesson, COUNT(*)::int AS learners
       FROM course_progress cp JOIN lessons l ON l.id=cp.last_lesson_id
       WHERE cp.progress < 100 AND cp.updated_at < NOW() - INTERVAL '7 days'
       GROUP BY cp.book_id,l.title ORDER BY learners DESC LIMIT 60`);
    const { rows: struggles } = await pool.query(
      `SELECT e.book_id AS "bookId", l.title AS lesson, e.step_id AS "stepId", e.name, COUNT(*)::int AS times, COUNT(DISTINCT ${visitor('e.')})::int AS people
       FROM analytics_events e JOIN lessons l ON l.id=e.lesson_id
       WHERE e.name IN ('exercise_wrong','exercise_skip','hint_used') AND e.created_at > ${since}
       GROUP BY e.book_id,l.title,e.step_id,e.name ORDER BY times DESC LIMIT 60`);
    const { rows: daily } = await pool.query(
      `SELECT to_char(date_trunc('day',created_at),'YYYY-MM-DD') AS day,
        COUNT(DISTINCT ${visitor()}) FILTER (WHERE name='visit')::int AS visitors,
        COUNT(*) FILTER (WHERE name='signup_complete')::int AS signups,
        COUNT(*) FILTER (WHERE name IN ('enroll','purchase'))::int AS enrollments,
        COUNT(*) FILTER (WHERE name='lesson_complete')::int AS lessons
       FROM analytics_events WHERE created_at > ${since} GROUP BY 1 ORDER BY 1`);
    // Bots, subscriptions and the phone app, counted from their own tables (people, not events)
    const { rows: [bots] } = await pool.query(
      `SELECT
        (SELECT COUNT(DISTINCT owner_id) FROM bots WHERE created_at > ${since})::int AS created,
        (SELECT COUNT(DISTINCT b.owner_id) FROM bot_versions v JOIN bots b ON b.id=v.bot_id WHERE v.status IN ('ready','archived') AND v.finished_at > ${since})::int AS ready,
        (SELECT COUNT(DISTINCT user_id) FROM bot_games WHERE bot_id IS NOT NULL AND created_at > ${since})::int AS played,
        (SELECT COUNT(DISTINCT user_id) FROM bot_games WHERE bot_id IS NOT NULL AND result='win' AND updated_at > ${since})::int AS won,
        (SELECT COUNT(DISTINCT ${visitor()}) FROM analytics_events WHERE name='share_result' AND created_at > ${since})::int AS shared,
        (SELECT COUNT(DISTINCT user_id) FROM bot_access WHERE created_at > ${since})::int AS joined,
        (SELECT COUNT(DISTINCT user_id) FROM bot_subscriptions WHERE status='active' AND created_at > ${since})::int AS subscribed`);
    const { rows: [app] } = await pool.query(
      `SELECT
        (SELECT COUNT(DISTINCT ${visitor()}) FROM analytics_events WHERE name='app_open' AND created_at > ${since})::int AS opened,
        (SELECT COUNT(DISTINCT user_id) FROM push_subscriptions)::int AS notifications,
        (SELECT COUNT(*) FROM users u WHERE u.daily_reminder AND EXISTS(SELECT 1 FROM push_subscriptions s WHERE s.user_id=u.id))::int AS daily,
        (SELECT COUNT(DISTINCT ${visitor()}) FROM analytics_events WHERE name='rate_prompt' AND created_at > ${since})::int AS "ratePrompts",
        (SELECT COUNT(DISTINCT ${visitor()}) FROM analytics_events WHERE name='rate_click' AND created_at > ${since})::int AS "rateClicks",
        (SELECT COUNT(*) FROM review_reports WHERE created_at > ${since})::int AS "reviewReports"`);
    const { rows: [guess] } = await pool.query(
      `SELECT
        COUNT(*) FILTER (WHERE daily)::int AS daily,
        COUNT(*) FILTER (WHERE NOT daily)::int AS extra,
        COUNT(DISTINCT COALESCE(user_id::text, client_id))::int AS players,
        COUNT(DISTINCT user_id) FILTER (WHERE NOT daily)::int AS "proPlayers",
        COALESCE(ROUND(AVG(score)), 0)::int AS "averageScore",
        (SELECT COUNT(*) FROM elo_games WHERE daily_date IS NULL)::int AS pool,
        (SELECT COUNT(*) FROM analytics_events WHERE name='elodle_share' AND created_at > ${since})::int AS shares
       FROM elo_guesses WHERE score IS NOT NULL AND guessed_at > ${since}`);
    send(res, 200, { days, funnel, courses, stops, struggles, daily, bots, app, guess });
    return true;
  }

  // ---------------------------------------------------------------- badges
  if (method === 'GET' && pathname === '/api/badges') {
    const user = await requireUser(req, res); if (!user) return true;
    const { rows } = await pool.query(`SELECT ${BADGE_COLUMNS} FROM course_badges WHERE user_id=$1 ORDER BY issued_at DESC`, [user.id]);
    send(res, 200, rows);
    return true;
  }
  if (method === 'GET' && (m = pathname.match(/^\/api\/badges\/([^/]+)$/))) {
    if (!UUID.test(m[1])) { send(res, 404, { error: 'Badge not found.' }); return true; }
    const { rows } = await pool.query(`SELECT ${BADGE_COLUMNS} FROM course_badges WHERE id=$1`, [m[1]]);
    rows.length ? send(res, 200, rows[0]) : send(res, 404, { error: 'Badge not found.' });
    return true;
  }

  // ---------------------------------------------------------------- promo codes
  if (method === 'GET' && pathname === '/api/admin/promos') {
    if (!await requireAdmin(req, res)) return true;
    const { rows } = await pool.query(`SELECT ${PROMO_COLUMNS} FROM promo_codes WHERE owner_id IS NULL AND created_by IS NULL ORDER BY created_at DESC`);
    send(res, 200, rows);
    return true;
  }
  if (method === 'POST' && pathname === '/api/admin/promos') {
    if (!await requireAdmin(req, res)) return true;
    let promo; try { promo = normalizePromoInput(await body(req)); } catch (error) { send(res, 400, { error: error.message }); return true; }
    const bookError = await promoBookError(pool, promo.bookId); if (bookError) { send(res, 400, { error: bookError }); return true; }
    const taken = await pool.query('SELECT 1 FROM promo_codes WHERE UPPER(code)=UPPER($1)', [promo.code]);
    if (taken.rowCount) { send(res, 409, { error: `The code ${promo.code} already exists.` }); return true; }
    const { rows } = await pool.query(`INSERT INTO promo_codes(code,discount_type,discount_value,expires_at,max_uses,active,book_id,applies_to,sub_tier,one_book) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING ${PROMO_COLUMNS}`, [promo.code, promo.type, promo.value, promo.expiresAt, promo.maxUses, promo.active, promo.bookId, promo.appliesTo, promo.subTier, promo.oneBook]);
    send(res, 201, rows[0]);
    return true;
  }
  if ((m = pathname.match(/^\/api\/admin\/promos\/([^/]+)$/)) && ['PATCH', 'DELETE'].includes(method)) {
    if (!await requireAdmin(req, res)) return true;
    if (!UUID.test(m[1])) { send(res, 404, { error: 'Promo code not found.' }); return true; }
    if (method === 'DELETE') {
      const result = await pool.query('DELETE FROM promo_codes WHERE id=$1 AND created_by IS NULL', [m[1]]);
      result.rowCount ? send(res, 200, { ok: true }) : send(res, 404, { error: 'Promo code not found.' });
      return true;
    }
    let promo; try { promo = normalizePromoInput(await body(req)); } catch (error) { send(res, 400, { error: error.message }); return true; }
    const bookError = await promoBookError(pool, promo.bookId); if (bookError) { send(res, 400, { error: bookError }); return true; }
    const { rows } = await pool.query(`UPDATE promo_codes SET code=$2,discount_type=$3,discount_value=$4,expires_at=$5,max_uses=$6,active=$7,book_id=$8,applies_to=$9,sub_tier=$10,one_book=$11 WHERE id=$1 AND owner_id IS NULL AND created_by IS NULL RETURNING ${PROMO_COLUMNS}`, [m[1], promo.code, promo.type, promo.value, promo.expiresAt, promo.maxUses, promo.active, promo.bookId, promo.appliesTo, promo.subTier, promo.oneBook]);
    rows.length ? send(res, 200, rows[0]) : send(res, 404, { error: 'Promo code not found.' });
    return true;
  }
  if (method === 'POST' && pathname === '/api/promo/check') {
    const user = await currentUser(req), data = await body(req), clientId = String(data.clientId || '');
    if (clientId.length < 8 || clientId.length > 100) { send(res, 400, { error: 'A valid cart session is required.' }); return true; }
    let code; try { code = normalizePromoCode(data.code); } catch (error) { send(res, 400, { error: error.message }); return true; }
    const promo = await findPromo(pool, code);
    const problem = promoProblem(promo) || ownerProblem(promo, user?.id);
    if (problem) { send(res, 404, { error: problem }); return true; }
    if (user) {
      const used = await pool.query('SELECT 1 FROM promo_redemptions WHERE promo_id=$1 AND user_id=$2', [promo.id, user.id]);
      if (used.rowCount) { send(res, 409, { error: 'You have already used this promo code.' }); return true; }
    }
    const { items, subtotal } = await cartSubtotal(pool, userCartKey(user, clientId));
    const target = await promoTarget(pool, promo, items);
    if (target.error) { send(res, 409, { error: target.error }); return true; }
    send(res, 200, { code: promo.code, type: promo.type, value: promo.value, bookId: promo.bookId, bookTitle: promo.bookTitle, oneBook: promo.oneBook, description: describePromo(promo), bookIds: target.ids, ...applyPromo(subtotal, promo, target.eligible) });
    return true;
  }
  if (method === 'POST' && pathname === '/api/orders') {
    const user = await currentUser(req), data = await body(req);
    if (!user) { send(res, 401, { error: 'Sign in to check out.' }); return true; }
    const clientId = String(data.clientId || ''), key = userCartKey(user, clientId);
    let code = null;
    if (data.promoCode) { try { code = normalizePromoCode(data.promoCode); } catch (error) { send(res, 400, { error: error.message }); return true; } }
    // paying by CliQ: the buyer asked for it, and the store has a WhatsApp number to arrange it on
    const whatsapp = data.whatsapp === true ? (await paymentSettings(pool)).whatsapp : '';
    const client = await pool.connect();
    let result;
    try {
      await client.query('BEGIN');
      await lockUser(client, user.id); // a double click makes one order, not two
      let promo = null;
      if (code) {
        promo = await findPromo(client, code, true);
        const problem = promoProblem(promo) || ownerProblem(promo, user.id);
        if (problem) { await client.query('ROLLBACK'); send(res, 409, { error: problem }); return true; }
        if (await promoUsed(client, promo.id, user.id)) { await client.query('ROLLBACK'); send(res, 409, { error: 'You have already used this promo code.' }); return true; }
      }
      const { items, subtotal } = await cartSubtotal(client, key);
      if (!items.length) { await client.query('ROLLBACK'); send(res, 400, { error: 'Your cart is empty.' }); return true; }
      if (await ownsAny(client, user.id, items.map(item => item.id))) { await client.query('ROLLBACK'); send(res, 409, { error: 'You already own this course. It is in your library.' }); return true; }
      let price = { subtotal, discount: 0, total: subtotal }, discounted = null;
      if (promo) {
        const target = await promoTarget(client, promo, items);
        if (target.error) { await client.query('ROLLBACK'); send(res, 409, { error: target.error }); return true; }
        price = applyPromo(subtotal, promo, target.eligible);
        discounted = target.ids;
      }
      // settled here: a code that covers everything, or an order waiting for a CliQ transfer. Cards go through /api/card/checkout
      if (price.total > 0 && !whatsapp) {
        await client.query('ROLLBACK');
        send(res, 409, { error: 'Paid courses are bought by card. Your cart is saved.' });
        return true;
      }
      const currency = await siteCurrency(client);
      const order = await createOrder(client, { user, clientKey: key, items, price, promoId: promo?.id || null, currency, discounted });
      const done = price.total > 0 ? null : await fulfilOrder(client, order.id, null);
      await client.query('DELETE FROM cart_items WHERE client_key=$1', [key]);
      await client.query('COMMIT');
      result = { order, items, price, currency, done };
    } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
    const { order, items, price, currency, done } = result;
    if (!done) {
      const message = { reference: order.reference, items: items.map(item => ({ title: item.title, price: Number(item.price) })), discount: price.discount, total: price.total, name: user.name, email: user.email };
      send(res, 201, { pending: true, orderNumber: order.orderNumber, reference: order.reference, ...price, whatsappUrl: whatsappLink(whatsapp, message, currency, data.language === 'ar' ? 'ar' : 'en') });
      return true;
    }
    for (const bookId of done.bookIds) await track(pool, 'purchase', { userId: user.id, clientId, bookId });
    send(res, 201, { orderNumber: order.orderNumber, bookIds: done.bookIds, ...price });
    return true;
  }

  // ---------------------------------------------------------------- study notes & bookmarks
  if (method === 'GET' && pathname === '/api/notes') {
    const user = await requireUser(req, res); if (!user) return true;
    const bookId = url.searchParams.get('bookId');
    const { rows } = await pool.query(
      `SELECT id,book_id AS "bookId",lesson_id AS "lessonId",step_index AS "stepIndex",step_title AS "stepTitle",kind,body,created_at AS "createdAt",updated_at AS "updatedAt"
       FROM study_notes WHERE user_id=$1 AND ($2::text IS NULL OR book_id=$2) ORDER BY created_at`, [user.id, bookId || null]);
    send(res, 200, rows);
    return true;
  }
  if (method === 'POST' && pathname === '/api/notes') {
    const user = await requireUser(req, res); if (!user) return true;
    const data = await body(req), kind = data.kind === 'bookmark' ? 'bookmark' : 'note', stepIndex = Number(data.stepIndex);
    if (!UUID.test(String(data.lessonId || '')) || !Number.isInteger(stepIndex) || stepIndex < 0) { send(res, 400, { error: 'Choose a lesson step first.' }); return true; }
    const text = String(data.body || '').trim();
    if (kind === 'note' && !text) { send(res, 400, { error: 'Write the note first.' }); return true; }
    if (text.length > 5000) { send(res, 400, { error: 'A note can be at most 5000 characters.' }); return true; }
    const lesson = await pool.query(
      `SELECT l.id FROM lessons l JOIN chapters c ON c.id=l.chapter_id JOIN books b ON b.id=c.book_id WHERE l.id=$1 AND b.id=$2
       AND (l.is_preview OR EXISTS(SELECT 1 FROM books f WHERE (f.id=b.id OR f.edition_group=b.edition_group)
         AND (EXISTS(SELECT 1 FROM purchases p WHERE p.book_id=f.id AND p.user_id=$3) OR EXISTS(SELECT 1 FROM course_enrollments e WHERE e.book_id=f.id AND e.user_id=$3)))
         OR (b.status='published' AND ${premiumOpensSql('$3::uuid', 'b')}) OR $4::boolean)`,
      [data.lessonId, String(data.bookId || ''), user.id, user.role === 'admin']);
    if (!lesson.rowCount) { send(res, 403, { error: 'Notes can be saved in your own courses.' }); return true; }
    const values = [user.id, data.bookId, data.lessonId, stepIndex, clip(data.stepTitle, 180), kind, text];
    const { rows } = kind === 'bookmark'
      ? await pool.query(`INSERT INTO study_notes(user_id,book_id,lesson_id,step_index,step_title,kind,body) VALUES($1,$2,$3,$4,$5,$6,$7)
          ON CONFLICT(user_id,lesson_id,step_index) WHERE kind='bookmark' DO UPDATE SET step_title=EXCLUDED.step_title,updated_at=NOW()
          RETURNING id,book_id AS "bookId",lesson_id AS "lessonId",step_index AS "stepIndex",step_title AS "stepTitle",kind,body,created_at AS "createdAt"`, values)
      : await pool.query(`INSERT INTO study_notes(user_id,book_id,lesson_id,step_index,step_title,kind,body) VALUES($1,$2,$3,$4,$5,$6,$7)
          RETURNING id,book_id AS "bookId",lesson_id AS "lessonId",step_index AS "stepIndex",step_title AS "stepTitle",kind,body,created_at AS "createdAt"`, values);
    send(res, 201, rows[0]);
    return true;
  }
  if ((m = pathname.match(/^\/api\/notes\/([^/]+)$/)) && ['PATCH', 'DELETE'].includes(method)) {
    const user = await requireUser(req, res); if (!user) return true;
    if (!UUID.test(m[1])) { send(res, 404, { error: 'Note not found.' }); return true; }
    if (method === 'DELETE') {
      const result = await pool.query('DELETE FROM study_notes WHERE id=$1 AND user_id=$2', [m[1], user.id]);
      result.rowCount ? send(res, 200, { ok: true }) : send(res, 404, { error: 'Note not found.' });
      return true;
    }
    const text = String((await body(req)).body || '').trim();
    if (!text || text.length > 5000) { send(res, 400, { error: 'A note needs text (at most 5000 characters).' }); return true; }
    const { rows } = await pool.query(`UPDATE study_notes SET body=$3,updated_at=NOW() WHERE id=$1 AND user_id=$2 AND kind='note' RETURNING id,body`, [m[1], user.id, text]);
    rows.length ? send(res, 200, rows[0]) : send(res, 404, { error: 'Note not found.' });
    return true;
  }

  // ---------------------------------------------------------------- help, problem reports, recovery
  if (method === 'POST' && pathname === '/api/support') {
    const user = await currentUser(req), data = await body(req);
    const kind = ['help', 'problem'].includes(data.kind) ? data.kind : 'help';
    const email = clip(data.email || user?.email, 254).toLowerCase();
    const message = clip(data.message, 5000);
    if (!user && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { send(res, 400, { error: 'Enter an email address so we can answer you.' }); return true; }
    if (message.length < 5) { send(res, 400, { error: 'Tell us a little more about it.' }); return true; }
    const recent = await pool.query(`SELECT COUNT(*)::int AS n FROM support_requests WHERE created_at > NOW() - INTERVAL '1 hour' AND (($1::uuid IS NOT NULL AND user_id=$1) OR email=$2)`, [user?.id || null, email]);
    if (recent.rows[0].n >= 5) { send(res, 429, { error: 'You have sent several messages in the last hour. Please wait before sending another.' }); return true; }
    await pool.query('INSERT INTO support_requests(kind,user_id,email,subject,message,context) VALUES($1,$2,$3,$4,$5,$6)', [kind, user?.id || null, email, clip(data.subject, 180), message, clip(data.context, 1000)]);
    if (kind === 'problem') await track(pool, 'problem_report', { userId: user?.id || null, clientId: data.clientId, bookId: typeof data.bookId === 'string' ? data.bookId : null });
    send(res, 201, { ok: true });
    return true;
  }
  if (method === 'POST' && pathname === '/api/auth/verify') {
    const token = String((await body(req)).token || '');
    const { rows } = await pool.query(`UPDATE email_verifications SET used_at=NOW() WHERE token_hash=$1 AND used_at IS NULL AND expires_at > NOW() RETURNING user_id`, [hash(token)]);
    if (!rows.length) { send(res, 400, { error: 'This confirmation link has expired or was already used.' }); return true; }
    await pool.query('UPDATE users SET email_verified_at=COALESCE(email_verified_at,NOW()) WHERE id=$1', [rows[0].user_id]);
    send(res, 200, { ok: true });
    return true;
  }
  if (method === 'POST' && pathname === '/api/auth/verify/resend') {
    const user = await requireUser(req, res); if (!user) return true;
    const { rows: [row] } = await pool.query('SELECT email_verified_at FROM users WHERE id=$1', [user.id]);
    if (row?.email_verified_at) { send(res, 200, { ok: true, verified: true }); return true; }
    const recent = await pool.query(`SELECT COUNT(*)::int AS n FROM email_verifications WHERE user_id=$1 AND created_at > NOW() - INTERVAL '1 hour'`, [user.id]);
    if (recent.rows[0].n >= 3) { send(res, 429, { error: 'We sent several emails in the last hour. Check your inbox and spam folder.' }); return true; }
    const sent = await sendVerification(pool, user, (await body(req)).language);
    sent ? send(res, 200, { ok: true }) : send(res, 503, { error: 'Email could not be sent right now. Please try again later.' });
    return true;
  }
  if (method === 'POST' && pathname === '/api/auth/recover') {
    const data = await body(req), email = clip(data.email, 254).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { send(res, 400, { error: 'Enter the email address of your account.' }); return true; }
    const { rows } = await pool.query('SELECT id,display_name AS name FROM users WHERE LOWER(email)=$1', [email]);
    if (mailEnabled()) {
      // Self-serve: email a one-hour link, at most three per hour per account.
      if (rows.length) {
        const recentLinks = await pool.query(`SELECT COUNT(*)::int AS n FROM password_resets WHERE user_id=$1 AND created_at > NOW() - INTERVAL '1 hour'`, [rows[0].id]);
        if (recentLinks.rows[0].n < 3) {
          const token = randomBytes(32).toString('base64url');
          await pool.query(`INSERT INTO password_resets(token_hash,user_id,expires_at) VALUES($1,$2,NOW() + INTERVAL '1 hour')`, [hash(token), rows[0].id]);
          const mail = composeEmail('reset', { link: `${appUrl()}/?reset=${token}`, name: rows[0].name, language: data.language, brand: await brandName(pool) });
          try { await sendMail({ to: email, ...mail }); } catch (error) { console.error('Reset email failed:', error.message); }
        }
      }
      send(res, 200, { ok: true, emailed: true });
      return true;
    }
    const recent = await pool.query(`SELECT 1 FROM support_requests WHERE kind='recovery' AND email=$1 AND status='open' AND created_at > NOW() - INTERVAL '1 day'`, [email]);
    if (rows.length && !recent.rowCount) await pool.query(`INSERT INTO support_requests(kind,user_id,email,subject,message) VALUES('recovery',$1,$2,'Account recovery',$3)`, [rows[0].id, email, clip(data.message, 2000) || 'Password reset requested.']);
    // Same answer whether or not the address is registered, so the form cannot be used to find accounts.
    send(res, 200, { ok: true });
    return true;
  }
  if (method === 'POST' && pathname === '/api/auth/reset') {
    const data = await body(req), token = String(data.token || ''), password = String(data.password || '');
    if (password.length < 8 || password.length > 200) { send(res, 400, { error: 'Password must be at least 8 characters.' }); return true; }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query('SELECT user_id FROM password_resets WHERE token_hash=$1 AND used_at IS NULL AND expires_at > NOW() FOR UPDATE', [hash(token)]);
      if (!rows.length) { await client.query('ROLLBACK'); send(res, 400, { error: 'This reset link has expired or was already used. Ask for a new one.' }); return true; }
      const salt = randomBytes(16).toString('hex'), digest = (await scrypt(password, salt, 64)).toString('hex');
      await client.query('UPDATE users SET password_salt=$2,password_hash=$3 WHERE id=$1', [rows[0].user_id, salt, digest]);
      await client.query('UPDATE password_resets SET used_at=NOW() WHERE user_id=$1 AND used_at IS NULL', [rows[0].user_id]);
      await client.query('DELETE FROM user_sessions WHERE user_id=$1', [rows[0].user_id]);
      await client.query(`UPDATE support_requests SET status='resolved' WHERE kind='recovery' AND user_id=$1 AND status='open'`, [rows[0].user_id]);
      await client.query('COMMIT');
      await issueSession(rows[0].user_id, res);
      const { rows: [user] } = await pool.query('SELECT id,display_name AS name,email,role,avatar FROM users WHERE id=$1', [rows[0].user_id]);
      send(res, 200, { user });
    } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
    return true;
  }
  if (method === 'PUT' && pathname === '/api/account/avatar') {
    const user = await requireUser(req, res); if (!user) return true;
    const avatar = normalizeAvatar((await body(req)).avatar);
    if (!avatar) { send(res, 400, { error: 'Choose an avatar first.' }); return true; }
    await pool.query('UPDATE users SET avatar=$2::jsonb WHERE id=$1', [user.id, JSON.stringify(avatar)]);
    send(res, 200, { user: { ...user, avatar } }); return true;
  }

  if (method === 'PUT' && pathname === '/api/account/name') {
    const user = await requireUser(req, res); if (!user) return true;
    const name = String((await body(req)).name || '').replace(/\s+/g, ' ').trim();
    if (name.length < 2 || name.length > 100) { send(res, 400, { error: 'Your name must be 2 to 100 characters.' }); return true; }
    // "Verified coach" was given to the person under the old name
    await pool.query('UPDATE users SET display_name=$2,instructor_verified_at=CASE WHEN display_name=$2 THEN instructor_verified_at END WHERE id=$1', [user.id, name]);
    send(res, 200, { user: { ...user, name } }); return true;
  }

  if (method === 'POST' && pathname === '/api/auth/password') {
    const user = await requireUser(req, res); if (!user) return true;
    const data = await body(req), next = String(data.next || ''), current = String(data.current || '');
    if (next.length < 8 || next.length > 200) { send(res, 400, { error: 'The new password must be at least 8 characters.' }); return true; }
    const { rows: [row] } = await pool.query('SELECT password_salt,password_hash,google_sub FROM users WHERE id=$1', [user.id]);
    const candidate = (await scrypt(current.slice(0, 200), row.password_salt, 64)).toString('hex');
    if (!row.google_sub && !sameHex(candidate, row.password_hash)) { send(res, 400, { error: 'Your current password is not correct.' }); return true; }
    const salt = randomBytes(16).toString('hex'), digest = (await scrypt(next, salt, 64)).toString('hex');
    await pool.query('UPDATE users SET password_salt=$2,password_hash=$3 WHERE id=$1', [user.id, salt, digest]);
    // whoever knew the old password is signed out: every other device, and every reset link not used yet
    await pool.query('UPDATE password_resets SET used_at=NOW() WHERE user_id=$1 AND used_at IS NULL', [user.id]);
    await pool.query('DELETE FROM user_sessions WHERE user_id=$1', [user.id]);
    await issueSession(user.id, res);
    send(res, 200, { ok: true });
    return true;
  }
  if (method === 'GET' && pathname === '/api/admin/support') {
    if (!await requireAdmin(req, res)) return true;
    const { rows } = await pool.query(
      `SELECT s.id,s.kind,s.email,s.subject,s.message,s.context,s.status,s.created_at AS "createdAt",s.user_id AS "userId",u.display_name AS "userName"
       FROM support_requests s LEFT JOIN users u ON u.id=s.user_id ORDER BY (s.status='open') DESC, s.created_at DESC LIMIT 300`);
    send(res, 200, rows);
    return true;
  }
  if (method === 'PATCH' && (m = pathname.match(/^\/api\/admin\/support\/([^/]+)$/))) {
    if (!await requireAdmin(req, res)) return true;
    const status = (await body(req)).status === 'resolved' ? 'resolved' : 'open';
    const { rows } = UUID.test(m[1]) ? await pool.query('UPDATE support_requests SET status=$2 WHERE id=$1 RETURNING id,status', [m[1], status]) : { rows: [] };
    rows.length ? send(res, 200, rows[0]) : send(res, 404, { error: 'Request not found.' });
    return true;
  }
  if (method === 'POST' && (m = pathname.match(/^\/api\/admin\/users\/([^/]+)\/reset-link$/))) {
    if (!await requireAdmin(req, res)) return true;
    if (!UUID.test(m[1])) { send(res, 404, { error: 'User not found.' }); return true; }
    const exists = await pool.query('SELECT 1 FROM users WHERE id=$1', [m[1]]);
    if (!exists.rowCount) { send(res, 404, { error: 'User not found.' }); return true; }
    const token = randomBytes(32).toString('base64url');
    await pool.query(`INSERT INTO password_resets(token_hash,user_id,expires_at) VALUES($1,$2,NOW() + INTERVAL '48 hours')`, [hash(token), m[1]]);
    send(res, 201, { path: `/?reset=${token}`, expiresInHours: 48 });
    return true;
  }

  // ---------------------------------------------------------------- Google sign-in
  if (method === 'GET' && pathname === '/api/auth/google/start') {
    const config = googleConfig(req);
    if (!config) { send(res, 404, { error: 'Google sign-in is not configured.' }); return true; }
    const state = randomBytes(24).toString('base64url');
    const params = new URLSearchParams({ client_id: config.clientId, redirect_uri: config.redirectUri, response_type: 'code', scope: 'openid email profile', state, prompt: 'select_account' });
    const secure = process.env.COOKIE_SECURE === 'true' ? '; Secure' : '';
    redirect(res, `https://accounts.google.com/o/oauth2/v2/auth?${params}`, { 'set-cookie': `cbp_oauth=${state}; HttpOnly; SameSite=Lax; Path=/api/auth/google; Max-Age=600${secure}` });
    return true;
  }
  if (method === 'GET' && pathname === '/api/auth/google/callback') {
    const config = googleConfig(req);
    const clear = 'cbp_oauth=; HttpOnly; SameSite=Lax; Path=/api/auth/google; Max-Age=0';
    const fail = reason => redirect(res, `/?auth_error=${encodeURIComponent(reason)}`, { 'set-cookie': clear });
    if (!config) { fail('Google sign-in is not configured.'); return true; }
    const state = url.searchParams.get('state') || '', expected = cookie(req, 'cbp_oauth');
    if (!expected || state !== expected) { fail('The Google sign-in expired. Please try again.'); return true; }
    if (url.searchParams.get('error')) { fail('Google sign-in was cancelled.'); return true; }
    let profile;
    try {
      const response = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST', signal: AbortSignal.timeout(15_000), headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ code: url.searchParams.get('code') || '', client_id: config.clientId, client_secret: config.secret, redirect_uri: config.redirectUri, grant_type: 'authorization_code' }),
      });
      const tokens = await response.json();
      if (!response.ok || !tokens.id_token) throw new Error(tokens.error_description || 'No ID token');
      // The ID token came straight from Google's token endpoint over TLS, so its claims can be read directly.
      profile = JSON.parse(Buffer.from(tokens.id_token.split('.')[1], 'base64url').toString('utf8'));
      if (profile.aud !== config.clientId || !['https://accounts.google.com', 'accounts.google.com'].includes(profile.iss) || profile.exp * 1000 < Date.now()) throw new Error('Invalid ID token');
    } catch (error) { console.error('Google sign-in failed:', error.message); fail('Google sign-in failed. Please try again.'); return true; }
    if (!profile.email || profile.email_verified !== true) { fail('Your Google email address is not verified.'); return true; }
    const email = String(profile.email).toLowerCase();
    let { rows } = await pool.query('SELECT id FROM users WHERE google_sub=$1', [profile.sub]);
    if (!rows.length) {
      // Linking Google to an existing account with the same address. If that address was never
      // confirmed, someone else may have registered it with a password they know: Google has now proved
      // who owns the address, so that password and every open session stop working.
      const { rows: match } = await pool.query('SELECT id,email_verified_at FROM users WHERE LOWER(email)=$1 AND google_sub IS NULL LIMIT 1', [email]);
      if (match.length) {
        const unconfirmed = !match[0].email_verified_at;
        const salt = randomBytes(16).toString('hex'), digest = (await scrypt(randomBytes(32).toString('hex'), salt, 64)).toString('hex');
        ({ rows } = await pool.query(
          `UPDATE users SET google_sub=$2, email_verified_at=COALESCE(email_verified_at, NOW()),
             password_salt=CASE WHEN $3 THEN $4 ELSE password_salt END,
             password_hash=CASE WHEN $3 THEN $5 ELSE password_hash END
           WHERE id=$1 AND google_sub IS NULL RETURNING id`,
          [match[0].id, profile.sub, unconfirmed, salt, digest]));
        if (rows.length && unconfirmed) await pool.query('DELETE FROM user_sessions WHERE user_id=$1', [rows[0].id]);
      }
    }
    let created = false;
    if (!rows.length) {
      const salt = randomBytes(16).toString('hex'), digest = (await scrypt(randomBytes(32).toString('hex'), salt, 64)).toString('hex');
      const name = clip(profile.name || email.split('@')[0], 100).padEnd(2, '.');
      ({ rows } = await pool.query('INSERT INTO users(display_name,email,password_salt,password_hash,google_sub,email_verified_at) VALUES($1,$2,$3,$4,$5,NOW()) RETURNING id', [name, email, salt, digest, profile.sub]));
      created = true;
    }
    await issueSession(rows[0].id, res);
    const sessionCookie = res.getHeader('set-cookie');
    await track(pool, created ? 'signup_complete' : 'signin_complete', { userId: rows[0].id });
    redirect(res, `/?signed_in=google${created ? '&new=1' : ''}`, { 'set-cookie': [sessionCookie, clear].flat() });
    return true;
  }

  return false;
}
