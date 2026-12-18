/**
 * Course orders. A verified payment (Google Play in server/routes/playBilling.js, cards in
 * server/routes/cardPayments.js) or a promo code that covers everything creates an order and fulfils it in the
 * same transaction. An order paid by CliQ (arranged on WhatsApp) waits until an admin approves it.
 */
import { randomBytes, randomInt } from 'node:crypto';
import { normalizeWhatsapp } from '../../src/commerce/whatsapp.js';
import { redeemPromo } from './promos.js';

export const PENDING_DAYS = 7;

/** Store payment settings: { whatsapp } (digits, or '' when paying by CliQ is off). */
export async function paymentSettings(db) {
  const { rows } = await db.query("SELECT value FROM app_settings WHERE key='payments'");
  return { whatsapp: normalizeWhatsapp(rows[0]?.value?.whatsapp) };
}

/** Characters that cannot be confused when read aloud or typed: no 0/O, 1/I/L. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const newReference = () => `CA-${Array.from({ length: 5 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')}`;

async function freeReference(db) {
  for (let i = 0; i < 8; i++) {
    const reference = newReference();
    if (!(await db.query('SELECT 1 FROM orders WHERE reference=$1', [reference])).rowCount) return reference;
  }
  throw new Error('Could not create an order reference. Try again.');
}

/**
 * Inserts a pending order and its items. `items`: [{ id, title, price }]; `price`: { subtotal,
 * discount, total }. Runs inside the caller's transaction.
 */
export async function createOrder(client, { user, clientKey, items, price, promoId = null, currency }) {
  const orderNumber = `CA-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString('hex').toUpperCase()}`;
  const reference = await freeReference(client);
  const { rows: [order] } = await client.query(
    `INSERT INTO orders(order_number,reference,customer_email,client_key,user_id,status,currency,subtotal,promo_id,discount,expires_at)
     VALUES($1,$2,$3,$4,$5,'pending_payment',$6,$7,$8,$9,NOW() + make_interval(days => $10)) RETURNING id,order_number AS "orderNumber",reference`,
    [orderNumber, reference, user.email, clientKey, user.id, currency.code, price.subtotal, promoId, price.discount || 0, PENDING_DAYS]);
  for (const item of items)
    await client.query('INSERT INTO order_items(order_id,book_id,title_at_purchase,unit_price) VALUES($1,$2,$3,$4)', [order.id, item.id, item.title, item.price]);
  return order;
}

/**
 * Marks a pending order paid and grants its courses, once: a second call returns null. Records the
 * promo redemption. Returns { order, bookIds }. Runs inside the caller's transaction.
 */
export async function fulfilOrder(client, orderId, adminId = null) {
  const { rows: [order] } = await client.query(
    `UPDATE orders SET status='paid',reviewed_by=$2,reviewed_at=CASE WHEN $2::uuid IS NULL THEN NULL ELSE NOW() END,expires_at=NULL
     WHERE id=$1 AND status='pending_payment' RETURNING *`, [orderId, adminId]);
  if (!order) return null;
  const { rows: items } = await client.query('SELECT book_id FROM order_items WHERE order_id=$1', [order.id]);
  for (const item of items)
    await client.query('INSERT INTO purchases(client_key,user_id,book_id,order_id) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING', [order.client_key, order.user_id, item.book_id, order.id]);
  if (order.promo_id && order.user_id) {
    await redeemPromo(client, order.promo_id, order.user_id, { orderId: order.id });
  }
  return { order, bookIds: items.map(item => item.book_id) };
}

/** Rejects a pending order. Returns false when it was already handled. */
export async function rejectOrder(db, orderId, adminId) {
  const { rowCount } = await db.query(
    "UPDATE orders SET status='cancelled',reviewed_by=$2,reviewed_at=NOW(),expires_at=NULL WHERE id=$1 AND status='pending_payment'", [orderId, adminId]);
  return rowCount > 0;
}

/** Cancels pending orders nobody paid for in time. */
export async function expirePendingOrders(db) {
  await db.query("UPDATE orders SET status='cancelled',expires_at=NULL WHERE status='pending_payment' AND expires_at IS NOT NULL AND expires_at < NOW()");
}
