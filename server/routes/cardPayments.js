/**
 * Card payments on the website through Polar (see server/lib/polar.js). The Android app
 * never uses this: it sells through Google Play.
 *
 * Checkout prices the cart or the plan in US dollars, opens a checkout at Polar and remembers what it was
 * for. Nothing is unlocked here or by the browser. Polar's signed webhook does it, once per checkout, and
 * a full refund or a lost dispute takes the access back.
 */
import { randomUUID } from 'node:crypto';
import { pool } from '../../db/pool.js';
import { send, body, InputError, NOT_HANDLED } from '../lib/http.js';
import { requireUser, requireAdmin } from '../lib/auth.js';
import { ownsAny, userCartKey } from '../lib/cart.js';
import { createOrder, fulfilOrder, refundOrder } from '../lib/orders.js';
import { findPromo, lockUser, promoUsed } from '../lib/promos.js';
import { polarClient, PolarError } from '../lib/polar.js';
import { revokePass } from '../lib/passRefund.js';
import { activate, botSettings, subscriptionPromo } from '../bots/routes.js';
import { cartSubtotal, promoTarget, track } from '../features.js';
import { applyPromo, normalizePromoCode, ownerProblem, promoProblem } from '../../src/commerce/promo.js';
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
  if (await ownsAny(pool, user.id, items.map(item => item.id))) throw new InputError('You already own this course. It is in your library.', 409);
  let promo = null, discount = 0, eligible = null;
  if (data.promoCode) {
    let promoCode; try { promoCode = normalizePromoCode(data.promoCode); } catch (error) { throw new InputError(error.message); }
    promo = await findPromo(pool, promoCode);
    const problem = promoProblem(promo) || ownerProblem(promo, user.id);
    if (problem) throw new InputError(problem, 409);
    if (await promoUsed(pool, promo.id, user.id)) throw new InputError('You have already used this promo code.', 409);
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

/** The site's address as the buyer sees it. Without APP_URL (a developer's computer) it is where the page came from. */
const siteAddress = req => String(process.env.APP_URL || req.headers.origin || `http://${req.headers.host || 'localhost'}`).replace(/\/+$/, '');

async function checkout(req, res, user, polar) {
  const data = await body(req);
  const settings = await botSettings(pool);
  if (!cardCurrencySupported(settings.currency.code)) return send(res, 503, { error: 'Card payments are not available.' });
  const kind = data.kind === 'pass' ? 'pass' : 'course';
  const quote = kind === 'pass' ? await quotePass(user, data, settings) : await quoteCart(user, data, settings.currency.code);
  if (quote.total < MIN_CARD_CENTS) return send(res, 409, { error: 'This total is too small to pay by card.' });

  // asked again for the same thing (a second tab, the back button): the same checkout, which can be paid only once
  const { rows: [open] } = await pool.query(
    `SELECT id,url FROM card_payments WHERE user_id=$1 AND kind=$2 AND state='open' AND url IS NOT NULL AND quote=$3::jsonb AND created_at>NOW()-INTERVAL '30 minutes'
     ORDER BY created_at DESC LIMIT 1`, [user.id, kind, JSON.stringify(quote)]);
  if (open) return send(res, 201, { ...open, total: dollars(quote.total) });

  const id = randomUUID();
  const site = siteAddress(req);
  const back = `${site}/${kind === 'pass' ? 'pricing' : 'cart'}`;
  let session;
  try {
    session = await polar.createCheckout({
      kind, cents: quote.total, reference: id, email: user.email, name: user.name, language: data.language,
      successUrl: `${back}?card=${id}`, returnUrl: back,
    });
  } catch (error) {
    if (!(error instanceof PolarError)) throw error;
    console.error(error.message);
    return send(res, 502, { error: 'The card checkout could not be opened. Please try again.' });
  }
  await pool.query('INSERT INTO card_payments(id,user_id,session_id,kind,quote,amount,url) VALUES($1,$2,$3,$4,$5::jsonb,$6,$7)',
    [id, user.id, session.id, kind, JSON.stringify(quote), dollars(quote.total), session.url]);
  return send(res, 201, { id, url: session.url, total: dollars(quote.total) });
}

// ---------------------------------------------------------------- webhook

/** Gives what a successful payment paid for. Returns the books granted, or null when there was nothing to do. */
async function grant(client, order) {
  const { rows: [payment] } = await client.query('SELECT * FROM card_payments WHERE session_id=$1 FOR UPDATE', [order.checkout_id]);
  // not ours, already granted by an earlier delivery, or refunded before this arrived
  if (!payment || payment.state !== 'open') return null;
  const { quote } = payment;
  const { rows: [user] } = await client.query('SELECT id,email FROM users WHERE id=$1', [payment.user_id]);
  if (user) await lockUser(client, user.id);
  // the price before tax, since a code or a tax can change what the buyer pays
  const note = !user ? 'account'
    : String(order.currency).toLowerCase() !== 'usd' || !(Number(order.subtotal_amount) >= quote.total) ? 'amount'
    // two checkouts can be open with one code, or for one course: only the first one paid counts
    : quote.discount > 0 && quote.promoId && await promoUsed(client, quote.promoId, user.id) ? 'code'
    : payment.kind === 'course' && await ownsAll(client, user.id, quote.lines.map(line => line.id)) ? 'owned'
    : null;
  if (note) {
    console.error(`Card order ${order.id} needs a look (${note}): paid ${order.subtotal_amount} ${order.currency}, expected ${quote.total} USD.`);
    await client.query("UPDATE card_payments SET state='review',payment_id=$2,note=$3 WHERE id=$1", [payment.id, order.id, note]);
    return null;
  }

  let orderId = null, subscriptionId = null, bookIds = [];
  if (payment.kind === 'course') {
    const clientKey = userCartKey(user, '');
    const created = await createOrder(client, {
      user, clientKey, items: quote.lines.map(line => ({ id: line.id, title: line.title, price: dollars(line.list), paid: dollars(line.cents ?? line.list) })),
      price: { subtotal: dollars(quote.subtotal), discount: dollars(quote.discount), total: dollars(quote.total) },
      promoId: await promoStillThere(client, quote.promoId), currency: { code: 'USD' },
    });
    ({ bookIds } = await fulfilOrder(client, created.id, null));
    orderId = created.id;
    await client.query('DELETE FROM cart_items WHERE client_key=$1 AND book_id=ANY($2)', [clientKey, bookIds]);
  } else {
    // started with the same rules as every other paid period
    const { rows: [sub] } = await client.query(
      `INSERT INTO bot_subscriptions(user_id,status,amount,currency,days,reference,plan,tier,promo_id,list_price,discount,starts_at,ends_at)
       VALUES($1,'active',$2,'USD',$3,$4,$5,$6,$7,$8,$9,NOW(),NOW()) RETURNING *`,
      [user.id, dollars(quote.total), quote.days, order.id, quote.planId, quote.tier, await promoStillThere(client, quote.promoId), dollars(quote.subtotal), dollars(quote.discount)]);
    await activate(client, sub, null);
    subscriptionId = sub.id;
  }
  await client.query("UPDATE card_payments SET state='granted',granted_at=NOW(),payment_id=$2,order_id=$3,subscription_id=$4 WHERE id=$1", [payment.id, order.id, orderId, subscriptionId]);
  return { userId: user.id, bookIds };
}

/** Every one of these courses was bought before: this payment would give nothing. */
async function ownsAll(client, userId, bookIds) {
  for (const id of bookIds) if (!await ownsAny(client, userId, [id])) return false;
  return true;
}

/** A code deleted between the checkout and the payment must not stop the purchase. */
const promoStillThere = async (client, promoId) => (promoId && (await client.query('SELECT 1 FROM promo_codes WHERE id=$1', [promoId])).rowCount ? promoId : null);

/** Everything was paid back (or a dispute was lost): the courses leave the account and the plan ends. */
async function revoke(client, checkoutId) {
  const { rows: [payment] } = await client.query('SELECT * FROM card_payments WHERE session_id=$1 FOR UPDATE', [checkoutId]);
  if (!payment || payment.state === 'revoked') return;
  if (payment.user_id) await lockUser(client, payment.user_id);
  if (payment.order_id) await refundOrder(client, payment.order_id);
  if (payment.subscription_id) await revokePass(client, payment.subscription_id);
  await client.query("UPDATE card_payments SET state='revoked',revoked_at=NOW() WHERE id=$1", [payment.id]);
}

/** Polar sends an event again until it gets a 2xx, and in any order, so everything here can safely run twice. */
async function webhook(req, res, polar) {
  // the signature covers the exact bytes, so it is checked before anything reads them
  const chunks = []; let size = 0;
  for await (const chunk of req) { size += chunk.length; if (size <= 1_000_000) chunks.push(chunk); }
  if (size > 1_000_000) return send(res, 413, { error: 'The request is too large.' });
  const event = polar.readWebhook(Buffer.concat(chunks), req.headers);
  if (!event) return send(res, 401, { error: 'The signature is not valid.' });

  const { type, data } = event;
  if (type === 'order.paid' && data.checkout_id) {
    const done = await withTransaction(client => grant(client, data));
    for (const bookId of done?.bookIds || []) await track(pool, 'purchase', { userId: done.userId, bookId });
  }
  // a refund of everything (a part of the price leaves the access), or a dispute the site lost
  const orderId = type === 'order.refunded' && data.status === 'refunded' ? data.id : type === 'dispute.updated' && data.status === 'lost' ? data.order_id : null;
  if (orderId) {
    // a refund can arrive before its payment, so Polar is asked which checkout it belongs to
    const { rows: [known] } = await pool.query('SELECT session_id FROM card_payments WHERE payment_id=$1', [orderId]);
    const checkoutId = known?.session_id || data.checkout_id || await polar.checkoutOfOrder(orderId);
    if (checkoutId) await withTransaction(client => revoke(client, checkoutId));
  }
  return send(res, 200, { received: true });
}

// ---------------------------------------------------------------- routes

export async function handleCardPaymentRoute(req, res, url) {
  const { pathname } = url;
  if (!pathname.startsWith('/api/card/') && pathname !== '/api/admin/card-payments') return NOT_HANDLED;
  const polar = polarClient();

  if (req.method === 'GET' && pathname === '/api/card/config') return send(res, 200, { enabled: polar.enabled });

  if (req.method === 'GET' && pathname === '/api/admin/card-payments') {
    if (!await requireAdmin(req, res)) return;
    const { rows } = await pool.query(
      `SELECT p.id,p.kind,p.payment_id AS "paymentId",p.amount::float AS amount,p.currency,p.state,p.note,p.quote->'lines' AS lines,
         p.created_at AS "createdAt",p.granted_at AS "grantedAt",p.revoked_at AS "revokedAt",u.display_name AS "userName",u.email AS "userEmail"
       FROM card_payments p LEFT JOIN users u ON u.id=p.user_id WHERE p.state<>'open' ORDER BY p.created_at DESC LIMIT 300`);
    return send(res, 200, { enabled: polar.enabled, environment: polar.environment, payments: rows });
  }

  if (!polar.enabled) return send(res, 503, { error: 'Card payments are not available.' });

  if (req.method === 'POST' && pathname === '/api/card/webhook') return webhook(req, res, polar);

  if (req.method === 'POST' && pathname === '/api/card/checkout') {
    const user = await requireUser(req, res); if (!user) return;
    return checkout(req, res, user, polar);
  }

  // what the page asks after paying, while it waits for the webhook
  const m = /^\/api\/card\/payments\/([0-9a-f-]{36})$/.exec(pathname);
  if (req.method === 'GET' && m) {
    const user = await requireUser(req, res); if (!user) return;
    const { rows: [payment] } = await pool.query('SELECT state,kind FROM card_payments WHERE id::text=$1 AND user_id=$2', [m[1], user.id]);
    return payment ? send(res, 200, payment) : send(res, 404, { error: 'This payment was not found.' });
  }
  return send(res, 404, { error: 'API route not found.' });
}
