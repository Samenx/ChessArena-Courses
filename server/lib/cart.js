import { pool } from '../../db/pool.js';

export function userCartKey(user, clientId) {
  return user ? `user:${user.id}` : `guest:${clientId}`;
}
export async function mergeGuestCart(user, clientId) {
  if (!clientId) return;
  const guestKey = `guest:${clientId}`,
    userKey = userCartKey(user, clientId),
    client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO cart_items(user_id,client_key,book_id) SELECT $1,$2,book_id FROM cart_items WHERE client_key=$3 ON CONFLICT(client_key,book_id) DO NOTHING`,
      [user.id, userKey, guestKey],
    );
    await client.query('DELETE FROM cart_items WHERE client_key=$1', [guestKey]);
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
