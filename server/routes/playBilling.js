/**
 * Purchases made in the Android app with Google Play billing.
 *
 * The app pays through Google Play, then sends the purchase token here. The server asks Google
 * whether the purchase is real and paid, grants it once per token, then tells Google it was
 * delivered by consuming it. Courses are consumed too: a course belongs to the Chess Arena account that
 * bought it, not to the Google account, so another Chess Arena account on the same phone can buy it
 * as well (an unconsumed purchase makes Google answer "already owned"). If that last step fails, an hourly job retries it,
 * because Google refunds purchases that are not acknowledged within three days. The same job revokes
 * purchases Google reports as refunded or charged back.
 */
import { pool } from '../../db/pool.js';
import { send, body, NOT_HANDLED } from '../lib/http.js';
import { requireUser, requireAdmin } from '../lib/auth.js';
import { userCartKey } from '../lib/cart.js';
import { createOrder, fulfilOrder, refundOrder } from '../lib/orders.js';
import { revokePass } from '../lib/passRefund.js';
import { lockUser } from '../lib/promos.js';
import { instructorSoldSql } from '../lib/instructorSales.js';
import { playClient, PlayError } from '../lib/googlePlay.js';
import { activate, activeSubscription, botSettings } from '../bots/routes.js';
import { parsePass, passProducts } from '../../src/commerce/playProducts.js';
import { normalizeCurrency } from '../../src/commerce/money.js';

const PRODUCT_ID = /^[a-z0-9][a-z0-9_.]{2,98}$/;

/** The price the app showed (from Google), kept for the records only: it never decides access. */
function shownPrice(input, fallback) {
  const value = Math.round(Number(input?.value) * 100) / 100;
  const code = String(input?.currency || '').toUpperCase();
  if (Number.isFinite(value) && value >= 0 && value <= 100000 && /^[A-Z]{3}$/.test(code)) return { amount: value, currency: code };
  return fallback;
}

async function siteCurrency(db) {
  const { rows } = await db.query("SELECT value FROM app_settings WHERE key='currency'");
  try { return normalizeCurrency(rows[0]?.value); } catch { return normalizeCurrency(undefined); }
}

/** Tells Google the purchase was delivered. Returns true once it is (or already was). */
export async function settle(row, play = playClient()) {
  try {
    await play.consume(row.product_id, row.purchase_token); // consuming also acknowledges
  } catch (error) {
    // a second attempt fails when the first one worked: check before giving up
    const state = await play.getProduct(row.product_id, row.purchase_token).catch(() => null);
    const done = state?.consumptionState === 1;
    if (!done) { console.error('Google Play acknowledge failed:', error.message); return false; }
  }
  await pool.query('UPDATE play_purchases SET settled=TRUE WHERE id=$1', [row.id]);
  return true;
}

/** Grants one verified purchase inside the caller's transaction. */
async function grant(client, user, { kind, productId, purchaseToken, googleOrderId, book, pass, price }) {
  const { rows: [row] } = await client.query(
    `INSERT INTO play_purchases(user_id,purchase_token,kind,product_id,google_order_id,amount,currency,book_id)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (purchase_token) DO NOTHING RETURNING *`,
    [user.id, purchaseToken, kind, productId, googleOrderId, price.amount, price.currency, book?.id || null]);
  if (!row) return null;
  if (kind === 'course') {
    const order = await createOrder(client, {
      user, clientKey: userCartKey(user, ''), items: [{ id: book.id, title: book.title, price: price.amount }],
      price: { subtotal: price.amount, discount: 0, total: price.amount }, currency: { code: price.currency },
    });
    await fulfilOrder(client, order.id, null);
    await client.query('UPDATE play_purchases SET order_id=$2 WHERE id=$1', [row.id, order.id]);
    return { ...row, order_id: order.id };
  }
  // a pass: an active subscription, started with the same rules as a confirmed payment
  const { rows: [sub] } = await client.query(
    `INSERT INTO bot_subscriptions(user_id,status,amount,currency,days,reference,plan,tier,starts_at,ends_at)
     VALUES($1,'active',$2,$3,$4,$5,$6,$7,NOW(),NOW()) RETURNING *`,
    [user.id, price.amount, price.currency, pass.days, googleOrderId || 'Google Play', `d${pass.days}`, pass.tier]);
  await activate(client, sub, null);
  await client.query('UPDATE play_purchases SET subscription_id=$2 WHERE id=$1', [row.id, sub.id]);
  return { ...row, subscription_id: sub.id };
}

async function verify(req, res, user, play) {
  const data = await body(req);
  const productId = String(data.productId || '').trim();
  const purchaseToken = String(data.purchaseToken || '').trim();
  if (!PRODUCT_ID.test(productId) || purchaseToken.length < 10 || purchaseToken.length > 4000) return send(res, 400, { error: 'This purchase could not be read.' });

  const known = async () => (await pool.query('SELECT * FROM play_purchases WHERE purchase_token=$1', [purchaseToken])).rows[0];
  const answerKnown = async row => {
    // finish the delivery first, whoever asks: until it is consumed, Google blocks buying it again
    if (!row.settled && row.state !== 'revoked') { await settle(row, play); row.settled = true; }
    if (row.user_id !== user.id) return send(res, 409, { error: 'This purchase belongs to another account.' });
    if (row.state === 'revoked') return send(res, 409, { error: 'This purchase was refunded.' });
    return send(res, 200, { granted: true, kind: row.kind, bookId: row.book_id, already: true });
  };
  const existing = await known();
  if (existing) return answerKnown(existing);

  const pass = parsePass(productId);
  const book = pass ? null : (await pool.query("SELECT id,title,price FROM books WHERE play_product_id=$1 ORDER BY (language='en') DESC, created_at LIMIT 1", [productId])).rows[0];
  if (!pass && !book) return send(res, 404, { error: 'This product is not sold in the app.' });

  let state;
  try { state = await play.getProduct(productId, purchaseToken); }
  catch (error) { return send(res, error instanceof PlayError ? error.status : 502, { error: error.message }); }
  if (state.purchaseState === 2) return send(res, 409, { error: 'This payment is still pending. It unlocks as soon as Google Play confirms it.' });
  if (state.purchaseState !== 0) return send(res, 409, { error: 'This purchase was cancelled.' });
  if (pass && state.consumptionState === 1) return send(res, 409, { error: 'This purchase was already used.' });

  const fallback = pass
    ? { amount: 0, currency: (await botSettings(pool)).currency.code }
    : { amount: Number(book.price) || 0, currency: (await siteCurrency(pool)).code };
  const price = shownPrice(data.price, fallback);
  const client = await pool.connect();
  let row;
  try {
    await client.query('BEGIN');
    row = await grant(client, user, { kind: pass ? 'pass' : 'course', productId, purchaseToken, googleOrderId: state.orderId || null, book, pass, price });
    await client.query(row ? 'COMMIT' : 'ROLLBACK');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(); }
  if (!row) return answerKnown(await known()); // the same purchase arrived twice at once
  await settle(row, play);
  return send(res, 201, {
    granted: true, kind: row.kind, bookId: row.book_id,
    subscription: pass ? await activeSubscription(pool, user.id) : undefined,
  });
}

/** Hourly: finish deliveries Google has not heard about, and take back refunded purchases. */
let voidedSince = 0;
export async function playMaintenance(play = playClient()) {
  if (!play.enabled) return;
  const { rows: open } = await pool.query("SELECT * FROM play_purchases WHERE NOT settled AND state='granted' AND created_at < NOW() - INTERVAL '1 minute' ORDER BY created_at LIMIT 200");
  for (const row of open) await settle(row, play);

  // Google refuses a start more than 30 days back, counted when the request arrives: a day less is always safe.
  const since = Math.max(voidedSince, Date.now() - 29 * 86_400_000);
  const started = Date.now();
  for (const voided of await play.voided(since)) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: [row] } = await client.query("UPDATE play_purchases SET state='revoked',revoked_at=NOW() WHERE purchase_token=$1 AND state='granted' RETURNING *", [voided.purchaseToken]);
      if (row?.user_id) await lockUser(client, row.user_id);
      if (row?.order_id) await refundOrder(client, row.order_id);
      if (row?.subscription_id) await revokePass(client, row.subscription_id);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally { client.release(); }
  }
  voidedSince = started - 3_600_000; // overlap an hour: revoking is idempotent
}

export async function handlePlayBillingRoute(req, res, url) {
  const { pathname } = url;
  if (!pathname.startsWith('/api/play/') && pathname !== '/api/admin/play-purchases' && pathname !== '/api/admin/play-price') return NOT_HANDLED;
  const play = playClient();

  if (req.method === 'GET' && pathname === '/api/play/config') {
    if (!play.enabled) return send(res, 200, { enabled: false });
    const [{ rows: courses }, settings] = await Promise.all([
      // instructors sell their paid books themselves: the app never offers them
      pool.query(`SELECT b.id AS "bookId",b.play_product_id AS "productId" FROM books b WHERE b.play_product_id IS NOT NULL AND b.status='published' AND NOT ${instructorSoldSql('b')}`),
      botSettings(pool),
    ]);
    return send(res, 200, { enabled: true, courses, passes: passProducts(settings) });
  }

  // what the app asks for a course in Jordan, to compare with the website's price
  if (req.method === 'GET' && pathname === '/api/admin/play-price') {
    const admin = await requireAdmin(req, res); if (!admin) return;
    const productId = url.searchParams.get('productId') || '';
    if (!play.enabled || !/^[a-z0-9][a-z0-9_.]{0,98}$/.test(productId)) return send(res, 200, { known: false });
    try { const found = await play.priceOf(productId); return send(res, 200, found ? { known: true, ...found } : { known: false, missing: true }); }
    catch (error) { return send(res, 200, { known: false, missing: error.status === 404 }); }
  }

  if (req.method === 'POST' && pathname === '/api/play/verify') {
    const user = await requireUser(req, res); if (!user) return;
    if (!play.enabled) return send(res, 503, { error: 'Purchases in the app are not set up yet.' });
    return verify(req, res, user, play);
  }

  if (req.method === 'GET' && pathname === '/api/admin/play-purchases') {
    if (!await requireAdmin(req, res)) return;
    const { rows } = await pool.query(
      `SELECT p.id,p.kind,p.product_id AS "productId",p.google_order_id AS "googleOrderId",p.amount::float AS amount,p.currency,p.state,p.settled,
         p.created_at AS "createdAt",p.revoked_at AS "revokedAt",u.display_name AS "userName",u.email AS "userEmail",b.title AS "bookTitle"
       FROM play_purchases p LEFT JOIN users u ON u.id=p.user_id LEFT JOIN books b ON b.id=p.book_id ORDER BY p.created_at DESC LIMIT 300`);
    return send(res, 200, { enabled: play.enabled, purchases: rows });
  }
  return send(res, 404, { error: 'API route not found.' });
}
