/**
 * Card payments on the website through Paddle (see server/lib/paddle.js). The Android app
 * never uses this: it sells through Google Play.
 *
 * Checkout prices the cart or the plan in US dollars, opens a Paddle transaction and remembers what it
 * was for. Nothing is unlocked here or by the browser. Paddle's signed webhook does it, once per
 * transaction, and an approved refund or a chargeback takes the access back.
 */
import { randomUUID } from 'node:crypto';
import { pool } from '../../db/pool.js';
import { send, body, InputError, NOT_HANDLED } from '../lib/http.js';
import { requireUser, requireAdmin } from '../lib/auth.js';
import { userCartKey } from '../lib/cart.js';
import { createOrder, fulfilOrder } from '../lib/orders.js';
import { findPromo } from '../lib/promos.js';
import { paddleClient, PaddleError, verifySignature } from '../lib/paddle.js';
import { clientIp } from '../lib/security.js';
import { revokePass } from '../lib/passRefund.js';
import { activate, botSettings, subscriptionPromo } from '../bots/routes.js';
import { cartSubtotal, promoTarget, track } from '../features.js';
import { applyPromo, normalizePromoCode, promoProblem } from '../../src/commerce/promo.js';
import { cardCurrencySupported, cardQuote, MIN_CARD_CENTS } from '../../src/commerce/cardPrice.js';

const dollars = cents => cents / 100;

async function withTransaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(); }
}

// ---------------------------------------------------------------- checkout

/** The cart as a quote: { lines, subtotal, discount, total, promoId } in US cents. */
async function quoteCart(user, data, code) {
  const { items, subtotal } = await cartSubtotal(pool, userCartKey(user, ''));
  if (!items.length) throw new InputError('Your cart is empty.');
  const owned = await pool.query('SELECT 1 FROM purchases WHERE user_id=$1 AND book_id=ANY($2)', [user.id, items.map(item => item.id)]);
  if (owned.rowCount) throw new InputError('You already own this course. It is in your library.', 409);
  let promo = null, discount = 0, eligible = null;
  if (data.promoCode) {
    let promoCode; try { promoCode = normalizePromoCode(data.promoCode); } catch (error) { throw new InputError(error.message); }
    promo = await findPromo(pool, promoCode);
    const problem = promoProblem(promo);
    if (problem) throw new InputError(problem, 409);
    const used = await pool.query('SELECT 1 FROM promo_redemptions WHERE promo_id=$1 AND user_id=$2', [promo.id, user.id]);
    if (used.rowCount) throw new InputError('You have already used this promo code.', 409);
    const target = await promoTarget(pool, promo, items);
    if (target.error) throw new InputError(target.error, 409);
    ({ discount } = applyPromo(subtotal, promo, target.eligible));
    eligible = target.ids;
  }
  return { ...cardQuote(items, { discount, code, eligible }), promoId: promo?.id || null };
}

/** A Pro or Premium plan as a quote, with what `grant` needs to start it. */
async function quotePass(user, data, settings) {
  const tier = data.tier === 'premium' ? 'premium' : 'pro';
  const plan = (tier === 'premium' ? settings.premiumPlans : settings.plans).find(item => item.id === data.planId);
  if (!plan) throw new InputError('Choose one of the plans.');
  let promo = null;
  if (data.promoCode) {
    const found = await subscriptionPromo(pool, user.id, data.promoCode, tier);
    if (found.error) throw new InputError(found.error, found.status);
    promo = found.promo;
  }
  const { discount } = applyPromo(plan.price, promo);
  const item = { id: `${tier}_${plan.id}`, title: `${tier === 'premium' ? 'Premium' : 'Pro'}, ${plan.days} days`, price: plan.price };
  return { ...cardQuote([item], { discount, code: settings.currency.code }), promoId: promo?.id || null, tier, planId: plan.id, days: plan.days };
}

async function checkout(req, res, user, paddle) {
  const data = await body(req);
  const settings = await botSettings(pool);
  if (!cardCurrencySupported(settings.currency.code)) return send(res, 503, { error: 'Card payments are not available.' });
  const kind = data.kind === 'pass' ? 'pass' : 'course';
  const quote = kind === 'pass' ? await quotePass(user, data, settings) : await quoteCart(user, data, settings.currency.code);
  if (quote.total < MIN_CARD_CENTS) return send(res, 409, { error: 'This total is too small to pay by card.' });

  const id = randomUUID();
  let transactionId;
  try {
    // a course the promo code makes free is not a line to pay; it is still granted with the others
    transactionId = await paddle.createTransaction({ lines: quote.lines.filter(line => line.cents > 0), paymentId: id, label: kind === 'pass' ? 'Subscription' : 'Course' });
  } catch (error) {
    if (!(error instanceof PaddleError)) throw error;
    console.error(error.message);
    return send(res, 502, { error: 'The card checkout could not be opened. Please try again.' });
  }
  await pool.query('INSERT INTO paddle_payments(id,user_id,transaction_id,kind,quote,amount) VALUES($1,$2,$3,$4,$5::jsonb,$6)',
    [id, user.id, transactionId, kind, JSON.stringify(quote), dollars(quote.total)]);
  // who this is at Paddle, once they have paid before
  const { rows: [known] } = await pool.query('SELECT customer_id FROM paddle_payments WHERE user_id=$1 AND customer_id IS NOT NULL ORDER BY created_at DESC LIMIT 1', [user.id]);
  return send(res, 201, { transactionId, total: dollars(quote.total), customerId: known?.customer_id || null });
}

// ---------------------------------------------------------------- webhook

/** Gives what a completed transaction paid for. Returns the books granted, or null when there was nothing to do. */
async function grant(client, transaction) {
  const { rows: [payment] } = await client.query('SELECT * FROM paddle_payments WHERE transaction_id=$1 FOR UPDATE', [transaction.id]);
  // not ours, already granted by an earlier delivery, or refunded before this arrived
  if (!payment || payment.state !== 'open') return null;
  if (/^ctm_[a-z0-9]+$/.test(transaction.customer_id || '')) await client.query('UPDATE paddle_payments SET customer_id=$2 WHERE id=$1', [payment.id, transaction.customer_id]);
  const { quote } = payment;
  const { rows: [user] } = await client.query('SELECT id,email FROM users WHERE id=$1', [payment.user_id]);
  const totals = transaction.details?.totals;
  if (!user || transaction.currency_code !== 'USD' || !(Number(totals?.total) >= quote.total)) {
    console.error(`Paddle payment ${transaction.id} needs a look: ${user ? `paid ${totals?.total} ${transaction.currency_code}, expected ${quote.total} USD` : 'the account was deleted'}.`);
    await client.query("UPDATE paddle_payments SET state='review' WHERE id=$1", [payment.id]);
    return null;
  }

  const itemOf = new Map((transaction.items || []).map(item => [item.price?.id, item.price?.custom_data?.item_id]));
  const lineItems = Object.fromEntries((transaction.details.line_items || []).filter(line => itemOf.get(line.price_id)).map(line => [line.id, itemOf.get(line.price_id)]));
  let orderId = null, subscriptionId = null, bookIds = [];
  if (payment.kind === 'course') {
    const clientKey = userCartKey(user, '');
    const order = await createOrder(client, {
      user, clientKey, items: quote.lines.map(line => ({ id: line.id, title: line.title, price: dollars(line.list) })),
      price: { subtotal: dollars(quote.subtotal), discount: dollars(quote.discount), total: dollars(quote.total) },
      promoId: await promoStillThere(client, quote.promoId), currency: { code: 'USD' },
    });
    ({ bookIds } = await fulfilOrder(client, order.id, null));
    orderId = order.id;
    await client.query('DELETE FROM cart_items WHERE client_key=$1 AND book_id=ANY($2)', [clientKey, bookIds]);
  } else {
    // started with the same rules as every other paid period
    const { rows: [sub] } = await client.query(
      `INSERT INTO bot_subscriptions(user_id,status,amount,currency,days,reference,plan,tier,promo_id,list_price,discount,starts_at,ends_at)
       VALUES($1,'active',$2,'USD',$3,$4,$5,$6,$7,$8,$9,NOW(),NOW()) RETURNING *`,
      [user.id, dollars(quote.total), quote.days, transaction.id, quote.planId, quote.tier, await promoStillThere(client, quote.promoId), dollars(quote.subtotal), dollars(quote.discount)]);
    await activate(client, sub, null);
    subscriptionId = sub.id;
  }
  await client.query("UPDATE paddle_payments SET state='granted',granted_at=NOW(),order_id=$2,subscription_id=$3,line_items=$4::jsonb WHERE id=$1", [payment.id, orderId, subscriptionId, JSON.stringify(lineItems)]);
  return { userId: user.id, bookIds };
}

/** A code deleted between the checkout and the payment must not stop the purchase. */
const promoStillThere = async (client, promoId) => (promoId && (await client.query('SELECT 1 FROM promo_codes WHERE id=$1', [promoId])).rowCount ? promoId : null);

/** Removes courses bought with this payment, unless another paid order of the same person holds them too. */
async function takeBack(client, payment, bookIds) {
  await client.query('DELETE FROM purchases WHERE order_id=$1 AND book_id=ANY($2)', [payment.order_id, bookIds]);
  await client.query(
    `INSERT INTO purchases(client_key,user_id,book_id,order_id)
     SELECT DISTINCT ON (oi.book_id) o.client_key,o.user_id,oi.book_id,o.id FROM orders o JOIN order_items oi ON oi.order_id=o.id
     WHERE o.user_id=$1 AND o.status='paid' AND o.id<>$2 AND oi.book_id=ANY($3)
       AND NOT EXISTS(SELECT 1 FROM paddle_payments pp WHERE pp.order_id=o.id AND pp.refunded_books ? oi.book_id)
     ORDER BY oi.book_id,o.created_at ON CONFLICT DO NOTHING`, [payment.user_id, payment.order_id, bookIds]);
}

/**
 * An approved refund or a chargeback. A full one takes everything back; refunding one whole course of a
 * larger order takes back that course. Part of a price (a goodwill refund) leaves the access, until
 * the refunds together reach the amount paid.
 */
async function refund(client, adjustment) {
  if (!['refund', 'chargeback'].includes(adjustment.action) || adjustment.status !== 'approved') return;
  const { rows: [payment] } = await client.query('SELECT * FROM paddle_payments WHERE transaction_id=$1 FOR UPDATE', [adjustment.transaction_id]);
  if (!payment || payment.state === 'revoked') return;

  const refunds = { ...payment.refunds, [adjustment.id]: Number(adjustment.totals?.total) || 0 };
  const full = adjustment.type === 'full' || Object.values(refunds).reduce((sum, cents) => sum + cents, 0) >= payment.quote.total;
  // Events can arrive out of order. Without the purchase there is no telling which course this was: ask Paddle to send it again.
  if (!full && payment.state === 'open') throw new Error(`Refund ${adjustment.id} arrived before its payment.`);

  const bought = payment.kind === 'course' ? payment.quote.lines.map(line => line.id) : [];
  const named = (adjustment.items || []).filter(item => item.type === 'full').map(item => payment.line_items[item.item_id]);
  const gone = full ? bought : bought.filter(id => named.includes(id) || payment.refunded_books.includes(id));
  if (payment.order_id) await takeBack(client, payment, gone);
  if (full) {
    if (payment.order_id) await client.query("UPDATE orders SET status='refunded' WHERE id=$1", [payment.order_id]);
    if (payment.subscription_id) await revokePass(client, payment.subscription_id);
  }
  await client.query('UPDATE paddle_payments SET refunds=$2::jsonb,refunded_books=$3::jsonb,state=CASE WHEN $4 THEN \'revoked\' ELSE state END,revoked_at=CASE WHEN $4 THEN NOW() ELSE revoked_at END WHERE id=$1',
    [payment.id, JSON.stringify(refunds), JSON.stringify(gone), full]);
}

/** Paddle sends an event again until it gets a 2xx, so everything here can safely run twice. */
async function webhook(req, res, paddle) {
  const allowed = await paddle.fromPaddle(clientIp(req));
  if (allowed === null) return send(res, 503, { error: 'Please send this again later.' });
  if (!allowed) return send(res, 403, { error: 'This address is not allowed.' });
  // the signature covers the exact bytes, so it is checked before anything reads them
  const chunks = []; let size = 0;
  for await (const chunk of req) { size += chunk.length; if (size <= 1_000_000) chunks.push(chunk); }
  if (size > 1_000_000) return send(res, 413, { error: 'The request is too large.' });
  const raw = Buffer.concat(chunks);
  if (!verifySignature(raw, req.headers['paddle-signature'], paddle.secret)) return send(res, 401, { error: 'The signature is not valid.' });

  const event = JSON.parse(raw.toString('utf8'));
  if (event.event_type === 'transaction.completed') {
    const done = await withTransaction(client => grant(client, event.data));
    for (const bookId of done?.bookIds || []) await track(pool, 'purchase', { userId: done.userId, bookId });
  } else if (event.event_type === 'adjustment.created' || event.event_type === 'adjustment.updated') {
    await withTransaction(client => refund(client, event.data));
  }
  return send(res, 200, { received: true });
}

// ---------------------------------------------------------------- routes

export async function handlePaddleRoute(req, res, url) {
  const { pathname } = url;
  if (!pathname.startsWith('/api/paddle/') && pathname !== '/api/admin/paddle-payments') return NOT_HANDLED;
  const paddle = paddleClient();

  if (req.method === 'GET' && pathname === '/api/paddle/config')
    return send(res, 200, paddle.enabled ? { enabled: true, environment: paddle.environment, clientToken: paddle.clientToken } : { enabled: false });

  if (req.method === 'GET' && pathname === '/api/admin/paddle-payments') {
    if (!await requireAdmin(req, res)) return;
    const { rows } = await pool.query(
      `SELECT p.id,p.kind,p.transaction_id AS "transactionId",p.amount::float AS amount,p.currency,p.state,p.quote->'lines' AS lines,p.refunded_books AS "refundedBooks",
         p.created_at AS "createdAt",p.granted_at AS "grantedAt",p.revoked_at AS "revokedAt",u.display_name AS "userName",u.email AS "userEmail"
       FROM paddle_payments p LEFT JOIN users u ON u.id=p.user_id WHERE p.state<>'open' ORDER BY p.created_at DESC LIMIT 300`);
    return send(res, 200, { enabled: paddle.enabled, environment: paddle.environment, payments: rows });
  }

  if (!paddle.enabled) return send(res, 503, { error: 'Card payments are not available.' });

  if (req.method === 'POST' && pathname === '/api/paddle/webhook') return webhook(req, res, paddle);

  if (req.method === 'POST' && pathname === '/api/paddle/checkout') {
    const user = await requireUser(req, res); if (!user) return;
    return checkout(req, res, user, paddle);
  }

  // what the page asks after paying, while it waits for the webhook
  const m = /^\/api\/paddle\/payments\/(txn_[a-z0-9]+)$/.exec(pathname);
  if (req.method === 'GET' && m) {
    const user = await requireUser(req, res); if (!user) return;
    const { rows: [payment] } = await pool.query('SELECT state FROM paddle_payments WHERE transaction_id=$1 AND user_id=$2', [m[1], user.id]);
    return payment ? send(res, 200, payment) : send(res, 404, { error: 'This payment was not found.' });
  }
  return send(res, 404, { error: 'API route not found.' });
}
