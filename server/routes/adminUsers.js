/*
 * Admin: people and what they do.
 *  - GET  /api/admin/activity          every recorded action, newest first, with who did it
 *  - GET  /api/admin/people             accounts, searchable by name or email
 *  - GET  /api/admin/people/:id         one account: profile, courses, plans, numbers, activity
 *  - POST /api/admin/people/:id/books   give a course (both languages) / DELETE …/books/:bookId takes it back
 *  - POST /api/admin/people/:id/subscription   give Pro or Premium for some days
 *  - POST /api/admin/people/:id/subscription/:subId/end   end a plan now
 * Everything an admin changes is written to admin_actions, which also shows in the activity feed.
 */
import { pool } from '../../db/pool.js';
import { send, body, NOT_HANDLED } from '../lib/http.js';
import { requireAdmin } from '../lib/auth.js';
import { activate, activeSubscription } from '../bots/routes.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Groups for the activity filter. Each source below names its group. */
export const ACTIVITY_GROUPS = Object.freeze(['account', 'learning', 'shop', 'play', 'browsing', 'admin']);
const EVENT_GROUP = {
  signup_complete: 'account', signin_complete: 'account', signup_view: 'browsing', onboarding_pick: 'account',
  visit: 'browsing', course_view: 'browsing', search: 'browsing', help_open: 'browsing', app_open: 'browsing',
  puzzles_open: 'browsing', road_open: 'browsing', practice_open: 'learning',
  preview_start: 'learning', enroll: 'learning', lesson_start: 'learning', lesson_complete: 'learning', course_complete: 'learning',
  badge_earned: 'learning', voucher_earned: 'learning', exercise_wrong: 'learning', exercise_skip: 'learning', hint_used: 'learning', problem_report: 'learning',
  add_to_cart: 'shop', cart_view: 'shop', checkout_start: 'shop', purchase: 'shop',
  elodle_share: 'play', share_result: 'play', rate_prompt: 'browsing', rate_click: 'browsing',
};
const eventsIn = group => Object.keys(EVENT_GROUP).filter(name => EVENT_GROUP[name] === group);

/**
 * One SQL source per kind of action. Every source returns the same columns:
 * at, kind, grp, user_id, client_id, book_id, lesson_id, detail (jsonb).
 * $1 = since, $2 = before, $3 = user id or NULL, $4 = row limit, $5 = event names for this filter.
 */
const SOURCES = {
  events: `SELECT e.created_at AS at, e.name AS kind, NULL::text AS grp, e.user_id, e.client_id, e.book_id, e.lesson_id, '{}'::jsonb AS detail
    FROM analytics_events e WHERE e.created_at > $1 AND e.created_at < $2 AND ($3::uuid IS NULL OR e.user_id=$3) AND e.name = ANY($5::text[])
    ORDER BY e.created_at DESC LIMIT $4`,
  signup: `SELECT u.created_at, 'account_created', 'account', u.id, NULL, NULL, NULL::uuid, jsonb_build_object('google', u.google_sub IS NOT NULL)
    FROM users u WHERE u.created_at > $1 AND u.created_at < $2 AND ($3::uuid IS NULL OR u.id=$3) ORDER BY u.created_at DESC LIMIT $4`,
  puzzles: `SELECT a.created_at, 'puzzle', 'play', a.user_id, NULL, NULL, NULL::uuid,
      jsonb_build_object('result', a.result, 'delta', a.delta, 'rating', p.rating, 'title', p.title)
    FROM puzzle_attempts a LEFT JOIN puzzles p ON p.id=a.puzzle_id
    WHERE a.created_at > $1 AND a.created_at < $2 AND ($3::uuid IS NULL OR a.user_id=$3) ORDER BY a.created_at DESC LIMIT $4`,
  bots: `SELECT g.created_at, 'bot_game', 'play', g.user_id, NULL, g.book_id, NULL::uuid,
      jsonb_build_object('bot', b.name, 'status', g.status, 'result', g.result, 'ending', g.ending, 'timeClass', g.time_class, 'color', g.user_color, 'moves', COALESCE(array_length(g.moves,1),0))
    FROM bot_games g LEFT JOIN bots b ON b.id=g.bot_id
    WHERE g.created_at > $1 AND g.created_at < $2 AND ($3::uuid IS NULL OR g.user_id=$3) ORDER BY g.created_at DESC LIMIT $4`,
  evaluate: `SELECT COALESCE(a.answered_at,a.created_at), 'evaluate', 'play', a.user_id, a.client_id, NULL, NULL::uuid,
      jsonb_build_object('mark', a.mark, 'score', a.score, 'delta', a.delta, 'daily', a.daily, 'answered', a.answered_at IS NOT NULL)
    FROM eval_attempts a WHERE COALESCE(a.answered_at,a.created_at) > $1 AND COALESCE(a.answered_at,a.created_at) < $2 AND ($3::uuid IS NULL OR a.user_id=$3)
    ORDER BY COALESCE(a.answered_at,a.created_at) DESC LIMIT $4`,
  elodle: `SELECT g.guessed_at, 'elodle', 'play', g.user_id, g.client_id, NULL, NULL::uuid,
      jsonb_build_object('score', g.score, 'daily', g.daily, 'white', g.white_guess, 'black', g.black_guess)
    FROM elo_guesses g WHERE g.guessed_at IS NOT NULL AND g.guessed_at > $1 AND g.guessed_at < $2 AND ($3::uuid IS NULL OR g.user_id=$3)
    ORDER BY g.guessed_at DESC LIMIT $4`,
  orders: `SELECT o.created_at, 'order', 'shop', o.user_id, NULL, NULL, NULL::uuid,
      jsonb_build_object('number', o.order_number, 'status', o.status, 'total', o.subtotal - COALESCE(o.discount,0), 'currency', o.currency,
        'items', (SELECT COALESCE(jsonb_agg(i.title_at_purchase), '[]'::jsonb) FROM order_items i WHERE i.order_id=o.id))
    FROM orders o WHERE o.created_at > $1 AND o.created_at < $2 AND ($3::uuid IS NULL OR o.user_id=$3) ORDER BY o.created_at DESC LIMIT $4`,
  plans: `SELECT s.created_at, 'subscription', 'shop', s.user_id, NULL, NULL, NULL::uuid,
      jsonb_build_object('tier', s.tier, 'days', s.days, 'status', s.status, 'amount', s.amount, 'currency', s.currency, 'gift', s.reference='admin-gift')
    FROM bot_subscriptions s WHERE s.reference IS DISTINCT FROM 'admin-gift' AND s.created_at > $1 AND s.created_at < $2 AND ($3::uuid IS NULL OR s.user_id=$3) ORDER BY s.created_at DESC LIMIT $4`,
  reviews: `SELECT r.created_at, 'review', 'learning', r.user_id, NULL, r.book_id, NULL::uuid, jsonb_build_object('rating', r.rating)
    FROM course_reviews r WHERE r.created_at > $1 AND r.created_at < $2 AND ($3::uuid IS NULL OR r.user_id=$3) ORDER BY r.created_at DESC LIMIT $4`,
  support: `SELECT s.created_at, 'support', 'account', s.user_id, NULL, NULL, NULL::uuid, jsonb_build_object('subject', s.subject, 'kind', s.kind)
    FROM support_requests s WHERE s.created_at > $1 AND s.created_at < $2 AND ($3::uuid IS NULL OR s.user_id=$3) ORDER BY s.created_at DESC LIMIT $4`,
  admin: `SELECT a.created_at, a.action, 'admin', a.user_id, NULL, (a.detail->>'bookId'), NULL::uuid,
      a.detail || jsonb_build_object('admin', (SELECT COALESCE(NULLIF(x.display_name,''), x.email) FROM users x WHERE x.id=a.admin_id))
    FROM admin_actions a WHERE a.created_at > $1 AND a.created_at < $2 AND ($3::uuid IS NULL OR a.user_id=$3) ORDER BY a.created_at DESC LIMIT $4`,
};
const SOURCE_GROUP = { signup: 'account', puzzles: 'play', bots: 'play', evaluate: 'play', elodle: 'play', orders: 'shop', plans: 'shop', reviews: 'learning', support: 'account', admin: 'admin' };

/**
 * The activity feed: newest first, at most `limit` rows older than `before`.
 * `group` limits it to one ACTIVITY_GROUPS entry; `user` to one account; `visits` adds page visits.
 */
export async function activity(db, { days = 30, before = null, userId = null, group = '', limit = 100, visits = false } = {}) {
  const since = new Date(Date.now() - Math.min(Math.max(Number(days) || 30, 1), 3650) * 86400000);
  const until = before ? new Date(before) : new Date(Date.now() + 60000);
  if (Number.isNaN(until.getTime())) throw Object.assign(new Error('Bad date.'), { status: 400 });
  const take = Math.min(Math.max(Number(limit) || 100, 1), 300);
  let names = group ? eventsIn(group) : Object.keys(EVENT_GROUP);
  if (!visits) names = names.filter(name => name !== 'visit');
  const sources = Object.entries(SOURCES).filter(([key]) => key === 'events' || !group || SOURCE_GROUP[key] === group);
  const sql = `SELECT x.*, u.display_name AS name, u.email, b.title AS book_title, l.title AS lesson_title
    FROM (${sources.map(([, q]) => `(${q})`).join(' UNION ALL ')}) AS x(at, kind, grp, user_id, client_id, book_id, lesson_id, detail)
    LEFT JOIN users u ON u.id=x.user_id LEFT JOIN books b ON b.id=x.book_id LEFT JOIN lessons l ON l.id=x.lesson_id
    ORDER BY x.at DESC LIMIT $4`;
  const { rows } = await db.query(sql, [since, until, userId, take, names]);
  return {
    rows: rows.map(row => ({
      at: row.at, kind: row.kind, group: row.grp || EVENT_GROUP[row.kind] || 'browsing',
      userId: row.user_id, name: row.name || null, email: row.email || null, visitor: row.user_id ? null : (row.client_id || '').slice(0, 8) || null,
      bookId: row.book_id, book: row.book_title || null, lesson: row.lesson_title || null, detail: row.detail || {},
    })),
    more: rows.length === take,
  };
}

async function accountView(db, id) {
  const { rows: [user] } = await db.query(
    `SELECT u.id,u.display_name AS name,u.email,u.role,u.instructor_share::float AS share,u.created_at AS "createdAt",u.email_verified_at AS "verifiedAt",u.avatar,
       (u.google_sub IS NOT NULL) AS google, u.weekly_goal AS "weeklyGoal", u.daily_reminder AS "dailyReminder",
       (SELECT MAX(created_at) FROM analytics_events e WHERE e.user_id=u.id) AS "lastSeen"
     FROM users u WHERE u.id=$1`, [id]);
  if (!user) return null;
  const [courses, plans, numbers, badges] = await Promise.all([
    db.query(
      `SELECT b.id,b.title,b.language,b.status,b.price::float AS price,b.edition_group AS "editionGroup",src.how,src.since,src.granted_by AS "grantedBy",
         (SELECT COUNT(*) FROM lesson_progress p WHERE p.user_id=$1 AND p.book_id=b.id AND p.completed_at IS NOT NULL)::int AS done,
         (SELECT COUNT(*) FROM lessons l JOIN chapters c ON c.id=l.chapter_id WHERE c.book_id=b.id)::int AS lessons,
         (SELECT MAX(p.last_opened_at) FROM lesson_progress p WHERE p.user_id=$1 AND p.book_id=b.id) AS "lastOpened"
       FROM (SELECT book_id, 'bought' AS how, purchased_at AS since, NULL::uuid AS granted_by FROM purchases WHERE user_id=$1
             UNION ALL SELECT book_id, CASE WHEN granted_by IS NULL THEN 'free' ELSE 'given' END, enrolled_at, granted_by FROM course_enrollments WHERE user_id=$1) src
       JOIN books b ON b.id=src.book_id ORDER BY src.since DESC`, [id]),
    db.query(
      `SELECT id,tier,status,days,amount::float AS amount,currency,reference,starts_at AS "startsAt",ends_at AS "endsAt",created_at AS "createdAt",
         (reference='admin-gift') AS gift, (status='active' AND starts_at<=NOW() AND ends_at>NOW()) AS current
       FROM bot_subscriptions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50`, [id]),
    db.query(
      `SELECT
         (SELECT COUNT(*) FROM lesson_progress WHERE user_id=$1 AND completed_at IS NOT NULL)::int AS lessons,
         (SELECT COUNT(*) FROM puzzle_attempts WHERE user_id=$1)::int AS puzzles,
         (SELECT rating FROM puzzle_players WHERE user_id=$1) AS "puzzleRating",
         (SELECT COUNT(*) FROM bot_games WHERE user_id=$1)::int AS "botGames",
         (SELECT COUNT(*) FROM bots WHERE owner_id=$1)::int AS bots,
         (SELECT COUNT(*) FROM eval_attempts WHERE user_id=$1 AND answered_at IS NOT NULL)::int AS evaluated,
         (SELECT rating FROM eval_players WHERE user_id=$1) AS "evalRating",
         (SELECT COUNT(*) FROM elo_guesses WHERE user_id=$1 AND guessed_at IS NOT NULL)::int AS elodle,
         (SELECT COALESCE(SUM(subtotal - COALESCE(discount,0)),0)::float FROM orders WHERE user_id=$1 AND status='paid') AS "coursesSpent",
         (SELECT COALESCE(SUM(amount),0)::float FROM bot_subscriptions WHERE user_id=$1 AND status='active') AS "plansSpent"`, [id]),
    db.query('SELECT book_title AS "bookTitle",issued_at AS "issuedAt" FROM course_badges WHERE user_id=$1 ORDER BY issued_at DESC', [id]),
  ]);
  return {
    user, courses: courses.rows, plans: plans.rows, numbers: numbers.rows[0], badges: badges.rows,
    plan: await activeSubscription(db, id),
  };
}

const log = (db, adminId, userId, action, detail) =>
  db.query('INSERT INTO admin_actions(admin_id,user_id,action,detail) VALUES($1,$2,$3,$4)', [adminId, userId, action, JSON.stringify(detail)]);

export async function handleAdminUserRoute(req, res, url) {
  if (!url.pathname.startsWith('/api/admin/people') && url.pathname !== '/api/admin/activity') return NOT_HANDLED;
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  const q = url.searchParams;

  if (req.method === 'GET' && url.pathname === '/api/admin/activity') {
    const userId = q.get('user');
    if (userId && !UUID.test(userId)) return send(res, 400, { error: 'Unknown account.' });
    const group = ACTIVITY_GROUPS.includes(q.get('group')) ? q.get('group') : '';
    return send(res, 200, await activity(pool, { days: q.get('days'), before: q.get('before'), userId, group, visits: q.get('visits') === '1' }));
  }

  if (req.method === 'GET' && url.pathname === '/api/admin/people') {
    const term = (q.get('q') || '').trim().slice(0, 100);
    const page = Math.max(0, Number(q.get('page')) || 0);
    const { rows } = await pool.query(
      `SELECT u.id,u.display_name AS name,u.email,u.role,u.created_at AS "createdAt",u.avatar,
         (SELECT MAX(created_at) FROM analytics_events e WHERE e.user_id=u.id) AS "lastSeen",
         ((SELECT COUNT(*) FROM purchases p WHERE p.user_id=u.id) + (SELECT COUNT(*) FROM course_enrollments c WHERE c.user_id=u.id))::int AS courses,
         (SELECT s.tier FROM bot_subscriptions s WHERE s.user_id=u.id AND s.status='active' AND s.starts_at<=NOW() AND s.ends_at>NOW() ORDER BY (s.tier='premium') DESC LIMIT 1) AS plan,
         COUNT(*) OVER()::int AS total
       FROM users u
       WHERE $1='' OR u.email ILIKE '%'||$1||'%' OR u.display_name ILIKE '%'||$1||'%' OR u.id::text=$1
       ORDER BY u.created_at DESC LIMIT 50 OFFSET $2`, [term.replace(/[%_\\]/g, m => `\\${m}`), page * 50]);
    return send(res, 200, { users: rows.map(({ total, ...row }) => row), total: rows[0]?.total || 0, page });
  }

  const match = url.pathname.match(/^\/api\/admin\/people\/([^/]+)(?:\/(books|subscription)(?:\/([^/]+)(?:\/(end))?)?)?$/);
  if (!match) return send(res, 404, { error: 'Not found.' });
  const [, userId, part, partId, end] = match;
  if (!UUID.test(userId)) return send(res, 404, { error: 'Account not found.' });

  if (req.method === 'GET' && !part) {
    const view = await accountView(pool, userId);
    return view ? send(res, 200, view) : send(res, 404, { error: 'Account not found.' });
  }

  if (part === 'books' && req.method === 'POST' && !partId) {
    const { bookId } = await body(req);
    const { rows: books } = await pool.query(
      `SELECT id,title FROM books WHERE status<>'archived' AND (id=$1 OR (edition_group IS NOT NULL AND edition_group=(SELECT edition_group FROM books WHERE id=$1)))`,
      [String(bookId || '')]);
    if (!books.length) return send(res, 404, { error: 'Course not found.' });
    if (!(await pool.query('SELECT 1 FROM users WHERE id=$1', [userId])).rowCount) return send(res, 404, { error: 'Account not found.' });
    // one row per language edition, so the course opens in either language
    for (const book of books)
      await pool.query(
        `INSERT INTO course_enrollments(user_id,book_id,granted_by) VALUES($1,$2,$3)
         ON CONFLICT(user_id,book_id) DO UPDATE SET granted_by=COALESCE(course_enrollments.granted_by,EXCLUDED.granted_by)`,
        [userId, book.id, admin.id]);
    await log(pool, admin.id, userId, 'gave_course', { bookId: books[0].id, title: books.find(b => b.id === bookId)?.title || books[0].title });
    return send(res, 200, await accountView(pool, userId));
  }

  if (part === 'books' && req.method === 'DELETE' && partId) {
    const { rows: books } = await pool.query(
      'SELECT id,title FROM books WHERE id=$1 OR (edition_group IS NOT NULL AND edition_group=(SELECT edition_group FROM books WHERE id=$1))', [partId]);
    const { rowCount } = await pool.query('DELETE FROM course_enrollments WHERE user_id=$1 AND book_id = ANY($2::text[]) AND granted_by IS NOT NULL',
      [userId, books.map(book => book.id)]);
    if (!rowCount) return send(res, 409, { error: 'Only a course an admin gave can be taken back here. Bought courses are refunded from Payments.' });
    await log(pool, admin.id, userId, 'took_course', { bookId: partId, title: books.find(b => b.id === partId)?.title || books[0]?.title });
    return send(res, 200, await accountView(pool, userId));
  }

  if (part === 'subscription' && req.method === 'POST' && !partId) {
    const data = await body(req);
    const tier = data.tier === 'premium' ? 'premium' : data.tier === 'pro' ? 'pro' : null;
    const days = Math.round(Number(data.days));
    if (!tier) return send(res, 400, { error: 'Choose Pro or Premium.' });
    if (!(days >= 1 && days <= 3650)) return send(res, 400, { error: 'Choose between 1 and 3650 days.' });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (!(await client.query('SELECT 1 FROM users WHERE id=$1 FOR UPDATE', [userId])).rowCount) {
        await client.query('ROLLBACK');
        return send(res, 404, { error: 'Account not found.' });
      }
      const { rows: [sub] } = await client.query(
        `INSERT INTO bot_subscriptions(user_id,amount,currency,days,reference,plan,tier,list_price,discount) VALUES($1,0,'USD',$2,'admin-gift',$3,$4,0,0) RETURNING *`,
        [userId, days, `d${days}`, tier]);
      // the same rules as a paid period: it follows any time the person already has
      await activate(client, sub, admin.id);
      await log(client, admin.id, userId, 'gave_plan', { tier, days });
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    return send(res, 200, await accountView(pool, userId));
  }

  if (part === 'subscription' && req.method === 'POST' && partId && end) {
    const { rows: [sub] } = await pool.query(
      `UPDATE bot_subscriptions SET ends_at=GREATEST(starts_at,NOW()) WHERE id=$1 AND user_id=$2 AND status='active' AND ends_at>NOW() RETURNING tier`,
      [UUID.test(partId) ? partId : null, userId]);
    if (!sub) return send(res, 404, { error: 'That plan is not running.' });
    await log(pool, admin.id, userId, 'ended_plan', { tier: sub.tier });
    return send(res, 200, await accountView(pool, userId));
  }

  return send(res, 405, { error: 'Method not allowed.' });
}
