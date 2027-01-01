/**
 * Course orders, admin side: the store's WhatsApp number for CliQ payments, every order, and the CliQ
 * orders to approve or reject once the transfer shows in the bank app. Approving grants the courses at once.
 */
import { pool } from '../../db/pool.js';
import { send, body, NOT_HANDLED } from '../lib/http.js';
import { requireAdmin } from '../lib/auth.js';
import { appUrl, composeEmail, mailEnabled, sendMail } from '../lib/mail.js';
import { brandName, track } from '../features.js';
import { expirePendingOrders, fulfilOrder, paymentSettings, refundOrder, rejectOrder } from '../lib/orders.js';
import { normalizeWhatsapp } from '../../src/commerce/whatsapp.js';

const STATUSES = new Set(['pending_payment', 'paid', 'refunded', 'cancelled']);

async function emailPaid(user, language = 'en') {
  if (!mailEnabled() || !user?.email) return;
  const mail = composeEmail('paid', { link: `${appUrl()}/library`, name: user.name, language, brand: await brandName(pool) });
  try { await sendMail({ to: user.email, ...mail }); } catch (error) { console.error('Payment email failed:', error.message); }
}

export async function handlePaymentRoute(req, res, url) {
  const { pathname } = url, method = req.method;
  if (!pathname.startsWith('/api/admin/payments')) return NOT_HANDLED;
  const admin = await requireAdmin(req, res);
  if (!admin) return true;

  if (method === 'GET' && pathname === '/api/admin/payments/settings') return send(res, 200, await paymentSettings(pool));
  if (method === 'PUT' && pathname === '/api/admin/payments/settings') {
    const data = await body(req), raw = String(data.whatsapp ?? '').trim();
    const whatsapp = normalizeWhatsapp(raw);
    if (raw && !whatsapp) return send(res, 400, { error: 'Enter the WhatsApp number with the country code, for example +962 79 123 4567.' });
    await pool.query("INSERT INTO app_settings(key,value) VALUES('payments',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()", [JSON.stringify({ whatsapp })]);
    return send(res, 200, { whatsapp });
  }

  if (method === 'GET' && pathname === '/api/admin/payments') {
    await expirePendingOrders(pool);
    const status = STATUSES.has(url.searchParams.get('status')) ? url.searchParams.get('status') : 'pending_payment';
    const q = String(url.searchParams.get('q') || '').trim().slice(0, 100);
    const { rows } = await pool.query(
      `SELECT o.id,o.reference,o.order_number AS "orderNumber",o.status,o.currency,o.subtotal::float AS subtotal,o.discount::float AS discount,
         (o.subtotal-o.discount)::float AS total,o.created_at AS "createdAt",o.expires_at AS "expiresAt",o.reviewed_at AS "reviewedAt",
         u.display_name AS "userName",COALESCE(u.email,o.customer_email) AS "userEmail",p.code AS "promoCode",
         NOT EXISTS(SELECT 1 FROM card_payments c WHERE c.order_id=o.id) AND NOT EXISTS(SELECT 1 FROM play_purchases g WHERE g.order_id=o.id) AS "byHand",
         COALESCE((SELECT json_agg(json_build_object('id',oi.book_id,'title',oi.title_at_purchase,'price',oi.unit_price::float) ORDER BY oi.title_at_purchase) FROM order_items oi WHERE oi.order_id=o.id),'[]') AS items
       FROM orders o LEFT JOIN users u ON u.id=o.user_id LEFT JOIN promo_codes p ON p.id=o.promo_id
       WHERE o.reference IS NOT NULL AND o.status=$1
         AND ($2='' OR o.reference ILIKE '%'||$2||'%' OR u.email ILIKE '%'||$2||'%' OR u.display_name ILIKE '%'||$2||'%')
       ORDER BY o.created_at DESC LIMIT 200`, [status, q]);
    return send(res, 200, rows);
  }

  const m = pathname.match(/^\/api\/admin\/payments\/([0-9a-f-]{36})\/(approve|reject|refund)$/i);
  if (m && method === 'POST') {
    const [, id, action] = m;
    if (action === 'reject') {
      return (await rejectOrder(pool, id, admin.id)) ? send(res, 200, { ok: true }) : send(res, 409, { error: 'This order was already handled.' });
    }
    // card and Google Play refunds arrive by themselves; this one is for a CliQ order whose money was sent back
    if (action === 'refund' && (await pool.query('SELECT 1 FROM card_payments WHERE order_id=$1 UNION ALL SELECT 1 FROM play_purchases WHERE order_id=$1', [id])).rowCount)
      return send(res, 409, { error: 'Refund this payment in Polar or Google Play. The course is taken back by itself.' });
    const client = await pool.connect();
    let done;
    try {
      await client.query('BEGIN');
      if (action === 'refund') {
        const taken = await refundOrder(client, id, admin.id);
        await client.query('COMMIT');
        return taken ? send(res, 200, { ok: true }) : send(res, 409, { error: 'This order was already handled.' });
      }
      done = await fulfilOrder(client, id, admin.id);
      if (!done) { await client.query('ROLLBACK'); return send(res, 409, { error: 'This order was already handled.' }); }
      await client.query('COMMIT');
    } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
    const { rows: [buyer] } = await pool.query('SELECT display_name AS name,email FROM users WHERE id=$1', [done.order.user_id]);
    for (const bookId of done.bookIds) await track(pool, 'purchase', { userId: done.order.user_id, bookId });
    emailPaid(buyer);
    return send(res, 200, { ok: true, bookIds: done.bookIds });
  }
  return NOT_HANDLED;
}
