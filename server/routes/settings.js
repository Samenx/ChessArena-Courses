import { ensureHandle } from '../lib/instructorPage.js';
import { pool } from '../../db/pool.js';
import { normalizeSupport } from '../../src/branding/support.js';
import { normalizeAppearance, normalizeFooter } from '../../src/branding/site.js';
import { googleEnabled } from '../features.js';
import { mailEnabled } from '../lib/mail.js';
import { DEFAULT_BRAND, normalizeBrand } from '../../src/branding/brand.js';
import { forgetBrandName } from '../lib/brandCache.js';
import { DEFAULT_HOME, normalizeHome } from '../../src/branding/home.js';
import { normalizePages } from '../../src/branding/pages.js';
import { normalizeCurrency } from '../../src/commerce/money.js';
import { send, body, NOT_HANDLED } from '../lib/http.js';
import { paymentSettings } from '../lib/orders.js';
import { normalizeShare } from '../../src/commerce/instructor.js';
import { requireAdmin, requireCourseManager } from '../lib/auth.js';

/** Site settings, categories and user roles. Returns NOT_HANDLED when the request is for another route. */
export async function handleSettingsRoute(req, res, url) {
  if (req.method === 'GET' && url.pathname === '/api/settings') {
    const { rows } = await pool.query(
      "SELECT key,value FROM app_settings WHERE key IN ('hero_image','brand','home','support','appearance','footer','currency','pages','partners_visible')",
    );
    const stored = Object.fromEntries(rows.map(row => [row.key, row.value]));
    let home = DEFAULT_HOME;
    try {
      if (stored.home) home = normalizeHome(stored.home);
    } catch {}
    let support = normalizeSupport({});
    try {
      support = normalizeSupport(stored.support || {});
    } catch {}
    let appearance = normalizeAppearance({});
    try {
      appearance = normalizeAppearance(stored.appearance || {});
    } catch {}
    let footer = normalizeFooter(undefined);
    try {
      footer = normalizeFooter(stored.footer);
    } catch {}
    let currency = normalizeCurrency(null);
    try {
      currency = normalizeCurrency(stored.currency);
    } catch {}
    let pages = {};
    try {
      pages = normalizePages(stored.pages);
    } catch {}
    return send(res, 200, {
      heroImage: stored.hero_image?.url || '',
      brand: stored.brand ? normalizeBrand(stored.brand) : DEFAULT_BRAND,
      home,
      support,
      appearance,
      footer,
      currency,
      pages,
      partnersVisible: stored.partners_visible?.on === true,
      googleAuth: googleEnabled(),
      mail: mailEnabled(),
      payments: await paymentSettings(pool),
    });
  }
  if (req.method === 'GET' && url.pathname === '/api/categories') {
    const { rows } = await pool.query(
      "SELECT name FROM course_categories UNION SELECT DISTINCT category AS name FROM books WHERE category <> '' UNION SELECT DISTINCT unnest(categories) AS name FROM books ORDER BY name",
    );
    return send(
      res,
      200,
      rows.map(row => row.name),
    );
  }
  if (req.method === 'POST' && url.pathname === '/api/categories') {
    if (!(await requireCourseManager(req, res))) return;
    const data = await body(req),
      name = String(data.name || '').trim();
    if (!name || name.length > 80) return send(res, 400, { error: 'Category name is required (max 80 characters).' });
    const { rows } = await pool.query(
      'INSERT INTO course_categories(name) VALUES($1) ON CONFLICT(name) DO UPDATE SET name=EXCLUDED.name RETURNING name',
      [name],
    );
    return send(res, 201, { name: rows[0].name });
  }
  if (req.method === 'PUT' && url.pathname === '/api/settings') {
    if (!(await requireAdmin(req, res))) return;
    const data = await body(req);
    if (data.heroImage !== undefined && (typeof data.heroImage !== 'string' || data.heroImage.length > 2000))
      return send(res, 400, { error: 'Hero image URL must be text up to 2000 characters.' });
    let brand;
    if (data.brand !== undefined) {
      try {
        brand = normalizeBrand(data.brand);
      } catch (error) {
        return send(res, 400, { error: error.message });
      }
    }
    let home;
    if (data.home !== undefined) {
      try {
        home = normalizeHome(data.home);
      } catch (error) {
        return send(res, 400, { error: error.message });
      }
    }
    let support;
    if (data.support !== undefined) {
      try {
        support = normalizeSupport(data.support);
      } catch (error) {
        return send(res, 400, { error: error.message });
      }
    }
    let appearance, footer, currency, pages;
    try {
      if (data.pages !== undefined) pages = normalizePages(data.pages);
      if (data.appearance !== undefined) appearance = normalizeAppearance(data.appearance);
      if (data.footer !== undefined) footer = normalizeFooter(data.footer ?? {});
      if (data.currency !== undefined) currency = normalizeCurrency(data.currency);
    } catch (error) {
      return send(res, 400, { error: error.message });
    }
    const { rows } = await pool.query("SELECT key,value FROM app_settings WHERE key IN ('hero_image','brand','home')");
    const previous = Object.fromEntries(rows.map(row => [row.key, row.value]));
    const heroImage = data.heroImage === undefined ? previous.hero_image?.url || '' : data.heroImage.trim(),
      nextBrand = brand || (previous.brand ? normalizeBrand(previous.brand) : DEFAULT_BRAND),
      client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (data.heroImage !== undefined)
        await client.query(
          "INSERT INTO app_settings(key,value) VALUES ('hero_image',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value",
          [JSON.stringify({ url: heroImage })],
        );
      if (brand)
        await client.query(
          "INSERT INTO app_settings(key,value) VALUES ('brand',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value",
          [JSON.stringify(brand)],
        );
        forgetBrandName();
      if (home)
        await client.query(
          "INSERT INTO app_settings(key,value) VALUES ('home',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()",
          [JSON.stringify(home)],
        );
      if (support)
        await client.query(
          "INSERT INTO app_settings(key,value) VALUES ('support',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()",
          [JSON.stringify(support)],
        );
      for (const [key, value] of [
        ['appearance', appearance],
        ['footer', footer],
        ['currency', currency],
        ['pages', pages],
      ])
        if (value)
          await client.query(
            'INSERT INTO app_settings(key,value) VALUES ($1,$2::jsonb) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()',
            [key, JSON.stringify(value)],
          );
      await client.query('COMMIT');
      let nextHome = home || DEFAULT_HOME;
      if (!home && previous.home) {
        try {
          nextHome = normalizeHome(previous.home);
        } catch {}
      }
      return send(res, 200, {
        heroImage,
        brand: nextBrand,
        home: nextHome,
        ...(support ? { support } : {}),
        ...(appearance ? { appearance } : {}),
        ...(footer ? { footer } : {}),
        ...(currency ? { currency } : {}),
        ...(pages ? { pages } : {}),
      });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
  if (req.method === 'GET' && url.pathname === '/api/admin/users') {
    if (!(await requireAdmin(req, res))) return;
    const { rows } = await pool.query(
      'SELECT id,display_name AS name,email,role,instructor_share::float AS share,created_at AS "createdAt" FROM users ORDER BY created_at DESC',
    );
    return send(res, 200, rows);
  }
  const adminUserMatch = url.pathname.match(/^\/api\/admin\/users\/([^/]+)$/);
  if (req.method === 'PATCH' && adminUserMatch) {
    const me = await requireAdmin(req, res);
    if (!me) return;
    const data = await body(req);
    if (data.role !== undefined && !['student', 'instructor', 'admin'].includes(data.role)) return send(res, 400, { error: 'Invalid role.' });
    // an instructor's share of each sale, in percent
    let share = null;
    if (data.share !== undefined) {
      try { share = normalizeShare(data.share); } catch (error) { return send(res, 400, { error: error.message }); }
    }
    if (data.role && data.role !== 'admin' && adminUserMatch[1].toLowerCase() === me.id) return send(res, 409, { error: 'You cannot remove your own admin role. Ask another admin to do it.' });
    if (data.role === undefined && share === null) return send(res, 400, { error: 'No supported changes provided.' });
    const result = await pool.query(
      `UPDATE users SET instructor_blocked_at=CASE WHEN $1='student' AND role='instructor' THEN NOW() WHEN $1 IN ('instructor','admin') THEN NULL ELSE instructor_blocked_at END,
       role=COALESCE($1,role),instructor_share=COALESCE($3::numeric,instructor_share) WHERE id=$2
       RETURNING id,display_name AS name,email,role,instructor_share::float AS share,created_at AS "createdAt"`,
      [data.role ?? null, adminUserMatch[1], share],
    );
    if (data.role === 'instructor' && result.rowCount) await ensureHandle(pool, adminUserMatch[1]);
    return result.rowCount ? send(res, 200, result.rows[0]) : send(res, 404, { error: 'User not found.' });
  }
  return NOT_HANDLED;
}
