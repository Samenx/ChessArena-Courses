/** Every book is free to try: its first lessons, in reading order, are open to everyone. */
export const TRIAL_LESSONS = 3;

/**
 * Marks the first lessons of a book as the free trial and every other lesson as not free.
 * Run it after anything that adds, removes or reorders lessons.
 */
export async function applyTrial(db, bookId) {
  await db.query(
    `UPDATE lessons t SET is_preview=(r.n<=$2) FROM (
       SELECT l.id, ROW_NUMBER() OVER (ORDER BY c.position, c.id, l.position, l.id) AS n
       FROM lessons l JOIN chapters c ON c.id=l.chapter_id WHERE c.book_id=$1) r
     WHERE t.id=r.id AND t.is_preview IS DISTINCT FROM (r.n<=$2)`,
    [bookId, TRIAL_LESSONS],
  );
}
