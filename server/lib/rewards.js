/*
 * Course-finish vouchers. An admin sets a reward on a course (course_rewards); a learner who finishes
 * every lesson of it, in either language, gets a personal one-use promo code (promo_codes.owner_id).
 * The code copies the reward's terms when it is issued, so later edits to the reward do not change it.
 */
import { randomInt } from 'node:crypto';

// No 0/O or 1/I, so a code read off a screen is typed right.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newVoucherCode = () => `WIN-${Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')}`;

// The reward a book gives: its own, or the one set on another language edition of it.
const REWARD_OF_BOOK = `
  FROM books b JOIN course_rewards r ON r.book_id=b.id
    OR (b.edition_group IS NOT NULL AND r.book_id IN (SELECT f.id FROM books f WHERE f.edition_group=b.edition_group))`;

/** Map of book id → the voucher finishing it gives, for the course pages. Only active rewards. */
export async function rewardsByBook(db) {
  const { rows } = await db.query(
    `SELECT b.id AS "bookId",r.discount_type AS type,r.discount_value::float AS value,r.target_book_id AS "targetBookId",
       r.one_book AS "oneBook",r.valid_days AS "validDays" ${REWARD_OF_BOOK} WHERE r.active`);
  return new Map(rows.map(({ bookId, ...reward }) => [bookId, reward]));
}

const VOUCHER_COLUMNS = `p.id,p.code,p.discount_type AS type,p.discount_value::float AS value,p.expires_at AS "expiresAt",
  p.book_id AS "bookId",(SELECT t.title FROM books t WHERE t.id=p.book_id) AS "bookTitle",p.one_book AS "oneBook",
  p.earned_from AS "earnedFrom",(SELECT e.title FROM books e WHERE e.id=p.earned_from) AS "earnedTitle",p.created_at AS "earnedAt",
  p.active,EXISTS(SELECT 1 FROM promo_redemptions x WHERE x.promo_id=p.id) AS used`;

/** The learner's vouchers, newest first. */
export async function vouchersOf(db, userId) {
  const { rows } = await db.query(`SELECT ${VOUCHER_COLUMNS} FROM promo_codes p WHERE p.owner_id=$1 ORDER BY p.created_at DESC`, [userId]);
  return rows;
}

/**
 * Give the learner the voucher for finishing `bookId`, if the course has one and they have not had it
 * yet. Returns the new voucher, or null. Call it outside a transaction: a code clash is retried.
 */
export async function issueVoucher(db, userId, bookId) {
  const { rows: [reward] } = await db.query(`SELECT r.* ${REWARD_OF_BOOK} WHERE r.active AND b.id=$1 LIMIT 1`, [bookId]);
  if (!reward) return null;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const { rows } = await db.query(
        `INSERT INTO promo_codes(code,discount_type,discount_value,expires_at,max_uses,active,book_id,applies_to,one_book,owner_id,reward_id,earned_from)
         VALUES($1,$2,$3,CASE WHEN $4::int IS NULL THEN NULL ELSE NOW() + make_interval(days => $4::int) END,1,true,$5,'courses',$6,$7,$8,$9)
         ON CONFLICT (owner_id,earned_from) WHERE owner_id IS NOT NULL DO NOTHING RETURNING id`,
        [newVoucherCode(), reward.discount_type, reward.discount_value, reward.valid_days, reward.target_book_id, reward.one_book, userId, reward.id, reward.book_id]);
      if (!rows[0]) return null; // already earned
      const { rows: [voucher] } = await db.query(`SELECT ${VOUCHER_COLUMNS} FROM promo_codes p WHERE p.id=$1`, [rows[0].id]);
      return voucher;
    } catch (error) {
      if (error.code !== '23505') throw error; // another code with the same letters: draw again
    }
  }
  throw new Error('Could not create a voucher code.');
}

/** Issue any voucher the learner is owed for courses they finished before the reward was set up. */
export async function issueOwedVouchers(db, userId) {
  const { rows } = await db.query(
    `SELECT cp.book_id FROM course_progress cp WHERE cp.user_id=$1 AND cp.progress>=100
       AND EXISTS(SELECT 1 ${REWARD_OF_BOOK} WHERE r.active AND b.id=cp.book_id
         AND NOT EXISTS(SELECT 1 FROM promo_codes p WHERE p.owner_id=$1 AND p.earned_from=r.book_id))`, [userId]);
  for (const row of rows) await issueVoucher(db, userId, row.book_id);
}
