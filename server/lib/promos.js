/* Promo code lookups shared by the course checkout and the chess bot subscriptions. */
import { InputError } from './http.js';

/** The promo with this code (any letter case), or null. `lock` holds the row until the transaction ends. */
export async function findPromo(db, code, lock = false) {
  const { rows } = await db.query(
    `SELECT id,code,discount_type AS type,discount_value AS value,expires_at AS "expiresAt",max_uses AS "maxUses",used_count AS "usedCount",active,
       book_id AS "bookId",(SELECT b.title FROM books b WHERE b.id=promo_codes.book_id) AS "bookTitle",applies_to AS "appliesTo",sub_tier AS "subTier",
       one_book AS "oneBook",owner_id AS "ownerId",created_by AS "createdBy",paid_student AS "paidStudent"
     FROM promo_codes WHERE UPPER(code)=UPPER($1)${lock ? ' FOR UPDATE' : ''}`, [code]);
  return rows[0] ? { ...rows[0], value: Number(rows[0].value) } : null;
}

export const promoUsed = async (db, promoId, userId) =>
  (await db.query('SELECT 1 FROM promo_redemptions WHERE promo_id=$1 AND user_id=$2', [promoId, userId])).rowCount > 0;

/** For a discount given earlier (an order that waited for its transfer): one person gets each code once. */
export async function spendPromo(client, promoId, userId, source) {
  if (!await redeemPromo(client, promoId, userId, source))
    throw new InputError('This person already used this promo code for something else. Reject this one, and ask them to order again without the code.', 409);
}

/** Holds the account's row until the transaction ends, so two payments of one person run one after the other. */
export const lockUser = (client, userId) => client.query('SELECT 1 FROM users WHERE id=$1 FOR NO KEY UPDATE', [userId]);

/**
 * Records that a user spent a code, once per user, and counts the use. The source is
 * { orderId } or { subscriptionId }. Returns true when this was a new use.
 */
export async function redeemPromo(client, promoId, userId, { orderId = null, subscriptionId = null } = {}) {
  const used = await client.query('INSERT INTO promo_redemptions(promo_id,user_id,order_id,subscription_id) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING', [promoId, userId, orderId, subscriptionId]);
  if (used.rowCount) await client.query('UPDATE promo_codes SET used_count=used_count+1 WHERE id=$1', [promoId]);
  return used.rowCount > 0;
}
