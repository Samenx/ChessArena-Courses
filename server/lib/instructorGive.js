/** An instructor gives their own published book to a student, with no payment through the store. */
import { userCartKey } from './cart.js';
import { createOrder, fulfilOrder } from './orders.js';
import { recordSale } from './instructorSaleList.js';

export const OWNED = `SELECT 1 FROM books f WHERE (f.id=$1 OR (f.edition_group IS NOT NULL AND f.edition_group=$2))
  AND (EXISTS(SELECT 1 FROM purchases p WHERE p.book_id=f.id AND p.user_id=$3) OR EXISTS(SELECT 1 FROM course_enrollments e WHERE e.book_id=f.id AND e.user_id=$3))`;

/**
 * `person`: { id, email }, already locked by the caller. `book`: { id, title, price, edition_group }.
 * `free`: the student did not pay, so the sale is written down with no price. Returns false when they had it.
 */
export async function giveBook(client, { person, book, seller, currency, saleId = null, free = false }) {
  const had = (await client.query(OWNED, [book.id, book.edition_group, person.id])).rowCount > 0;
  if (!had && book.price > 0) {
    const order = await createOrder(client, { user: person, clientKey: userCartKey(person, ''), items: [book], price: { subtotal: book.price, discount: book.price, total: 0 }, currency });
    await fulfilOrder(client, order.id, null);
  } else if (!had) await client.query('INSERT INTO course_enrollments(user_id,book_id) VALUES($1,$2) ON CONFLICT(user_id,book_id) DO NOTHING', [person.id, book.id]);
  if (book.price > 0 && (!had || saleId)) await recordSale(client, { book: { ...book, seller }, userId: person.id, currency, saleId, gift: free ? { id: null, code: '', paidStudent: false } : null });
  return !had;
}
