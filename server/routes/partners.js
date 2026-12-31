import { pool } from '../../db/pool.js';
import { normalizePartners } from '../../src/partners/core.js';
import { send, body, NOT_HANDLED } from '../lib/http.js';
import { currentUser, requireAdmin } from '../lib/auth.js';

/** Off until an admin turns it on in Site settings → Partners. */
export async function partnersVisible() {
  const { rows } = await pool.query("SELECT value FROM app_settings WHERE key='partners_visible'");
  return rows[0]?.value?.on === true;
}

async function readPartners() {
  const { rows } = await pool.query("SELECT key,value FROM app_settings WHERE key IN ('partners','partners_visible')");
  const stored = Object.fromEntries(rows.map(row => [row.key, row.value]));
  let items = [];
  try { items = normalizePartners(stored.partners?.items || []); } catch { /* an unreadable list shows as empty */ }
  return { visible: stored.partners_visible?.on === true, items };
}

const save = (key, value) => pool.query(
  'INSERT INTO app_settings(key,value) VALUES ($1,$2::jsonb) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()',
  [key, JSON.stringify(value)],
);

/** The partners page. While it is hidden, only admins can read it. */
export async function handlePartnerRoute(req, res, url) {
  if (url.pathname !== '/api/partners') return NOT_HANDLED;
  if (req.method === 'GET') {
    const partners = await readPartners();
    if (!partners.visible && (await currentUser(req))?.role !== 'admin') return send(res, 404, { error: 'This page is not available.' });
    return send(res, 200, partners);
  }
  if (req.method === 'PUT') {
    if (!(await requireAdmin(req, res))) return;
    const data = await body(req);
    let items;
    if (data.visible !== undefined && typeof data.visible !== 'boolean') return send(res, 400, { error: 'No supported changes provided.' });
    if (data.items !== undefined) {
      try { items = normalizePartners(data.items); } catch (error) { return send(res, 400, { error: error.message }); }
    }
    if (items) await save('partners', { items });
    if (data.visible !== undefined) await save('partners_visible', { on: data.visible });
    return send(res, 200, await readPartners());
  }
  return NOT_HANDLED;
}
