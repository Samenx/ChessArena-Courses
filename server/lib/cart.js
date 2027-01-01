import { pool } from '../../db/pool.js';

export function userCartKey(user, clientId) {
  return user ? `user:${user.id}` : `guest:${clientId}`;
}
/** Every language edition of a course opens with one purchase, so the cart keeps only the edition added last. */
const oneEdition = (db, key) => db.query(
  `DELETE FROM cart_items ci USING books b WHERE ci.client_key=$1 AND b.id=ci.book_id AND b.edition_group IS NOT NULL
     AND EXISTS(SELECT 1 FROM cart_items o JOIN books ob ON ob.id=o.book_id WHERE o.client_key=$1 AND ob.edition_group=b.edition_group AND (o.created_at,o.book_id)>(ci.created_at,ci.book_id))`, [key]);

/** True when one of these courses, in any language, is already in the account's library (bought or given). */
export async function ownsAny(db, userId, bookIds) {
  const { rowCount } = await db.query(
    `SELECT 1 FROM books b JOIN books f ON f.id=b.id OR f.edition_group=b.edition_group
     WHERE b.id=ANY($2) AND (EXISTS(SELECT 1 FROM purchases p WHERE p.user_id=$1 AND p.book_id=f.id)
       OR EXISTS(SELECT 1 FROM course_enrollments e WHERE e.user_id=$1 AND e.book_id=f.id)) LIMIT 1`, [userId, bookIds]);
  return rowCount > 0;
}

export async function addToCart(user, key, bookId) {
  await pool.query(
    'INSERT INTO cart_items(user_id,client_key,book_id) VALUES($1,$2,$3) ON CONFLICT(client_key,book_id) DO NOTHING',
    [user?.id || null, key, bookId],
  );
  await oneEdition(pool, key);
}
export async function mergeGuestCart(user, clientId) {
  if (!clientId) return;
  const guestKey = `guest:${clientId}`,
    userKey = userCartKey(user, clientId),
    client = await pool.connect();
  try {
    // most requests have nothing to move: one quick look, no transaction
    if (!(await client.query('SELECT 1 FROM cart_items WHERE client_key=$1 LIMIT 1', [guestKey])).rowCount) return;
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO cart_items(user_id,client_key,book_id) SELECT $1,$2,book_id FROM cart_items WHERE client_key=$3 ON CONFLICT(client_key,book_id) DO NOTHING`,
      [user.id, userKey, guestKey],
    );
    await client.query('DELETE FROM cart_items WHERE client_key=$1', [guestKey]);
    await oneEdition(client, userKey);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
export async function readCart(key) {
  const { rows } = await pool.query('SELECT book_id AS id FROM cart_items WHERE client_key=$1 ORDER BY created_at', [
    key,
  ]);
  return rows.map(row => row.id);
}
