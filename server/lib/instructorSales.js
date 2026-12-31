/**
 * Paid books by instructors. The instructor sells them on WhatsApp and is paid directly, so no store
 * checkout (cart, card, CliQ, Google Play) may sell them. An admin's own books are not affected.
 */
const group = (a, b) => `(${a}.id=${b}.id OR (${b}.edition_group IS NOT NULL AND ${a}.edition_group=${b}.edition_group))`;

/** SQL: the instructor a book belongs to (NULL for the store's own). The same rule as `courseInstructor`. */
export const sellerSql = alias =>
  `(SELECT su.id FROM books sb JOIN users su ON su.id=sb.created_by AND su.role='instructor' WHERE ${group('sb', alias)} ORDER BY (sb.id=${alias}.id) DESC LIMIT 1)`;

/** SQL condition: a paid book its instructor sells. */
export const instructorSoldSql = alias => `(${alias}.price>0 AND ${sellerSql(alias)} IS NOT NULL)`;

/** SQL condition: the fee is paid. It is paid once per book, so its translations are covered too. */
export const feePaidSql = alias => `EXISTS(SELECT 1 FROM books fb WHERE fb.fee_paid_at IS NOT NULL AND ${group('fb', alias)})`;

export const FEE_ERROR = 'Mark the $10 fee as paid first. A paid book by an instructor cannot be published without it.';

/**
 * Whether changing a book to `next` ({ price?, status? }) would put a paid instructor book on sale without
 * its fee. A book that is already on sale can still be edited.
 */
export async function feeMissing(db, bookId, next = {}) {
  const { rows: [book] } = await db.query(
    `SELECT b.price::float AS price,b.status,${sellerSql('b')} AS seller,${feePaidSql('b')} AS paid FROM books b WHERE b.id=$1`, [bookId]);
  if (!book?.seller || book.paid) return false;
  const onSale = (price, status) => status === 'published' && Number(price) > 0;
  return onSale(next.price ?? book.price, next.status ?? book.status) && !onSale(book.price, book.status);
}
