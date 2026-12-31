import { pool } from '../../db/pool.js';
import { send, body, NOT_HANDLED } from '../lib/http.js';
import { currentUser } from '../lib/auth.js';
import { userCartKey, mergeGuestCart, readCart } from '../lib/cart.js';
import { premiumOpensSql, premiumSql } from '../lib/catalog.js';
import { instructorSoldSql } from '../lib/instructorSales.js';

/** Cart and orders. Returns NOT_HANDLED when the request is for another route. */
export async function handleCommerceRoute(req, res, url) {
  if (url.pathname === '/api/cart' && req.method === 'GET') {
    const user = await currentUser(req),
      clientId = url.searchParams.get('clientId') || '';
    if (clientId.length < 8 || clientId.length > 100)
      return send(res, 400, { error: 'A valid cart session is required.' });
    if (user) await mergeGuestCart(user, clientId);
    const key = userCartKey(user, clientId);
    await pool.query(
      'DELETE FROM cart_items ci USING purchases p WHERE ci.client_key=$1 AND p.book_id=ci.book_id AND ((p.user_id IS NOT NULL AND p.user_id=$2) OR p.client_key=$3)',
      [key, user?.id || null, clientId],
    );
    if (user)
      await pool.query(
        'DELETE FROM cart_items ci USING course_enrollments e WHERE ci.client_key=$1 AND e.user_id=$2 AND e.book_id=ci.book_id',
        [key, user.id],
      );
    if (user)
      // Premium already includes every course the store sells: nothing left to pay for
      await pool.query(`DELETE FROM cart_items WHERE client_key=$1 AND ${premiumSql('$2::uuid')}`, [key, user.id]);
    // an instructor's paid book is bought from the instructor, never through the cart
    await pool.query(`DELETE FROM cart_items ci USING books b WHERE ci.client_key=$1 AND b.id=ci.book_id AND ${instructorSoldSql('b')}`, [key]);
    const { rows } = await pool.query('SELECT book_id AS id FROM cart_items WHERE client_key=$1 ORDER BY created_at', [
      key,
    ]);
    return send(
      res,
      200,
      rows.map(row => row.id),
    );
  }
  if (url.pathname === '/api/cart' && req.method === 'POST') {
    const user = await currentUser(req),
      data = await body(req),
      clientId = String(data.clientId || ''),
      bookId = String(data.bookId || '');
    if (clientId.length < 8 || clientId.length > 100)
      return send(res, 400, { error: 'A valid cart session is required.' });
    if (user) await mergeGuestCart(user, clientId);
    const book = await pool.query(
      `SELECT id FROM books WHERE id=$1 AND price>0 AND status='published' AND NOT ${instructorSoldSql('books')} AND EXISTS(SELECT 1 FROM chapters c JOIN lessons l ON l.chapter_id=c.id WHERE c.book_id=books.id) AND NOT EXISTS(SELECT 1 FROM purchases p WHERE p.book_id IN (SELECT f.id FROM books f WHERE f.id=books.id OR f.edition_group=books.edition_group) AND (($2::uuid IS NOT NULL AND p.user_id=$2) OR ($2::uuid IS NULL AND p.client_key=$3))) AND NOT EXISTS(SELECT 1 FROM course_enrollments e WHERE $2::uuid IS NOT NULL AND e.user_id=$2::uuid AND e.book_id IN (SELECT f.id FROM books f WHERE f.id=books.id OR f.edition_group=books.edition_group)) AND NOT ${premiumSql('$2::uuid')}`,
      [bookId, user?.id || null, clientId],
    );
    if (!book.rowCount) {
      // say which rule refused it, so the page can fix itself instead of showing a riddle
      const { rows: [why] } = await pool.query(
        `SELECT b.price,b.status,${instructorSoldSql('b')} AS instructor,${premiumOpensSql('$2::uuid', 'b')} AS premium,
           (EXISTS(SELECT 1 FROM purchases p WHERE p.book_id IN (SELECT f.id FROM books f WHERE f.id=b.id OR f.edition_group=b.edition_group) AND (($2::uuid IS NOT NULL AND p.user_id=$2) OR ($2::uuid IS NULL AND p.client_key=$3)))
            OR EXISTS(SELECT 1 FROM course_enrollments e WHERE $2::uuid IS NOT NULL AND e.user_id=$2::uuid AND e.book_id IN (SELECT f.id FROM books f WHERE f.id=b.id OR f.edition_group=b.edition_group))) AS owned
         FROM books b WHERE b.id=$1`,
        [bookId, user?.id || null, clientId],
      ).catch(() => ({ rows: [] }));
      const reason = !why ? 'missing'
        : why.owned ? 'owned'
        : why.premium ? 'premium'
        : !(Number(why.price) > 0) ? 'free'
        : why.instructor ? 'instructor'
        : 'unavailable';
      const error = {
        missing: 'This course no longer exists.',
        owned: 'You already own this course. It is in your library.',
        premium: 'This course is included in your Premium plan. Open it from your library.',
        free: 'This course is free. Add it to your library instead.',
        instructor: 'This book is sold by its instructor. Buy it from the book’s page.',
        unavailable: 'This course is not on sale yet.',
      }[reason];
      return send(res, 409, { error, reason });
    }
    const key = userCartKey(user, clientId);
    await pool.query(
      'INSERT INTO cart_items(user_id,client_key,book_id) VALUES($1,$2,$3) ON CONFLICT(client_key,book_id) DO NOTHING',
      [user?.id || null, key, bookId],
    );
    return send(res, 200, { ok: true, items: await readCart(key) });
  }
  const cartItemMatch = url.pathname.match(/^\/api\/cart\/([^/]+)$/);
  if (cartItemMatch && req.method === 'DELETE') {
    const user = await currentUser(req),
      clientId = url.searchParams.get('clientId') || '';
    if (clientId.length < 8 || clientId.length > 100)
      return send(res, 400, { error: 'A valid cart session is required.' });
    if (user) await mergeGuestCart(user, clientId);
    const key = userCartKey(user, clientId);
    await pool.query('DELETE FROM cart_items WHERE client_key=$1 AND book_id=$2', [key, cartItemMatch[1]]);
    return send(res, 200, { ok: true, items: await readCart(key) });
  }
  if (url.pathname === '/api/cart' && req.method === 'DELETE') {
    const user = await currentUser(req),
      clientId = url.searchParams.get('clientId') || '';
    if (clientId.length < 8 || clientId.length > 100)
      return send(res, 400, { error: 'A valid cart session is required.' });
    if (user) await mergeGuestCart(user, clientId);
    await pool.query('DELETE FROM cart_items WHERE client_key=$1', [userCartKey(user, clientId)]);
    return send(res, 200, { ok: true, items: [] });
  }
  if (req.method === 'GET' && url.pathname === '/api/orders') {
    const user = await currentUser(req);
    if (!user) return send(res, 401, { error: 'Sign in required.' });
    const { rows } = await pool.query(
      `SELECT o.id,o.order_number AS "orderNumber",o.reference,o.status,o.currency,o.subtotal,o.discount,o.created_at AS created,o.expires_at AS "expiresAt",COALESCE(json_agg(json_build_object('id',b.id,'title',oi.title_at_purchase,'price',oi.unit_price)) FILTER (WHERE oi.id IS NOT NULL),'[]') AS items FROM orders o LEFT JOIN order_items oi ON oi.order_id=o.id LEFT JOIN books b ON b.id=oi.book_id WHERE o.user_id=$1 AND NOT (o.status='cancelled' AND o.reviewed_at IS NULL AND o.reference IS NOT NULL) GROUP BY o.id ORDER BY o.created_at DESC`,
      [user.id],
    );
    return send(
      res,
      200,
      rows.map(o => ({
        ...o,
        amount: Number(o.subtotal) - Number(o.discount || 0),
        items: o.items.map(i => ({ ...i, price: Number(i.price) })),
      })),
    );
  }
  return NOT_HANDLED;
}
