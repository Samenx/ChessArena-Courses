import { formatMoney } from './money.js';
/* Promo codes: admin input validation and price calculation, shared by the server and the cart. */

export function normalizePromoCode(value) {
  const code = String(value || '').trim().toUpperCase();
  if (!/^[A-Z0-9_-]{3,40}$/.test(code)) throw new Error('A promo code is 3–40 letters, digits, - or _.');
  return code;
}

/** Validate what an admin typed. Returns the row to store. */
export function normalizePromoInput(input = {}) {
  const code = normalizePromoCode(input.code);
  const { type, value } = normalizeDiscount(input);
  let expiresAt = null;
  if (input.expiresAt) {
    const date = new Date(input.expiresAt);
    if (Number.isNaN(date.getTime())) throw new Error('Enter a valid expiry date.');
    expiresAt = date.toISOString();
  }
  let maxUses = null;
  if (input.maxUses !== undefined && input.maxUses !== null && input.maxUses !== '') {
    maxUses = Number(input.maxUses);
    if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 1_000_000) throw new Error('The number of people allowed must be a whole number of at least 1.');
  }
  const appliesTo = PROMO_SCOPES.includes(input.appliesTo) ? input.appliesTo : 'courses';
  const bookId = appliesTo === 'courses' && typeof input.bookId === 'string' && input.bookId.trim() ? input.bookId.trim().slice(0, 200) : null;
  const subTier = appliesTo === 'subscriptions' && SUB_TIERS.includes(input.subTier) ? input.subTier : null;
  const oneBook = appliesTo === 'courses' && !bookId && input.oneBook === true;
  return { code, type, value, expiresAt, maxUses, active: input.active !== false, appliesTo, bookId, subTier, oneBook };
}

/** The discount part of a promo or a course reward, checked. */
function normalizeDiscount(input) {
  const type = input.type === 'amount' ? 'amount' : 'percent';
  const value = Math.round(Number(input.value) * 100) / 100;
  if (!Number.isFinite(value) || value <= 0) throw new Error('The discount must be more than zero.');
  if (type === 'percent' && value > 100) throw new Error('A percentage discount can be at most 100%.');
  if (type === 'amount' && value > 100000) throw new Error('The discount amount is too large.');
  return { type, value };
}

/**
 * Validate a course-finish voucher an admin set up: finishing `bookId` gives a voucher of this
 * discount, for any course, any one course, or only `targetBookId`, valid `validDays` days (null = always).
 */
export function normalizeRewardInput(input = {}) {
  const bookId = typeof input.bookId === 'string' ? input.bookId.trim().slice(0, 200) : '';
  if (!bookId) throw new Error('Choose the course that gives the voucher.');
  const { type, value } = normalizeDiscount(input);
  const targetBookId = typeof input.targetBookId === 'string' && input.targetBookId.trim() ? input.targetBookId.trim().slice(0, 200) : null;
  const oneBook = !targetBookId && input.oneBook === true;
  let validDays = null;
  if (input.validDays !== undefined && input.validDays !== null && input.validDays !== '') {
    validDays = Number(input.validDays);
    if (!Number.isInteger(validDays) || validDays < 1 || validDays > 3650) throw new Error('Days valid must be a whole number from 1 to 3650.');
  }
  return { bookId, type, value, targetBookId, oneBook, validDays, active: input.active !== false };
}

/** Why a personal voucher cannot be used by this account, or '' when it can. */
export function ownerProblem(promo, userId) {
  if (!promo?.ownerId) return '';
  if (!userId) return 'Sign in with the account that earned this voucher to use it.';
  return promo.ownerId === userId ? '' : 'This voucher belongs to another account.';
}

/** What a code can be used on: courses (the cart), chess bot subscriptions, or both. */
export const PROMO_SCOPES = ['courses', 'subscriptions', 'all'];
export const SUB_TIERS = ['pro', 'premium'];
const TIER_NAMES = { pro: 'Pro', premium: 'Premium' };

export const promoForCourses = promo => !promo?.appliesTo || promo.appliesTo === 'courses' || promo.appliesTo === 'all';
export const promoForSubscriptions = promo => promo?.appliesTo === 'subscriptions' || promo?.appliesTo === 'all';

/** Why a promo cannot be used on a subscription of this tier, or '' when it can. */
export function subscriptionPromoProblem(promo, tier) {
  if (!promoForSubscriptions(promo)) return 'This promo code is for courses. It cannot be used on a subscription.';
  if (promo.subTier && tier && promo.subTier !== tier) return `This promo code only works for ${TIER_NAMES[promo.subTier]} plans.`;
  return '';
}

/** Why a stored promo cannot be used right now, or '' when it can. */
export function promoProblem(promo, now = new Date()) {
  if (!promo) return 'That promo code does not exist.';
  if (promo.active === false) return 'That promo code is no longer active.';
  if (promo.expiresAt && new Date(promo.expiresAt) <= now) return 'That promo code has expired.';
  if (promo.maxUses && Number(promo.usedCount || 0) >= Number(promo.maxUses)) return 'That promo code has been fully used.';
  return '';
}

const cents = n => Math.round(Number(n || 0) * 100) / 100;

/**
 * Discount for a subtotal (in dollars, rounded to cents). `eligible` is the part of the subtotal
 * the code may discount — for a code limited to one course, that course's price. Never more than it.
 */
export function applyPromo(subtotal, promo, eligible = subtotal) {
  const base = Math.max(0, cents(subtotal));
  if (!promo) return { subtotal: base, discount: 0, total: base };
  const target = Math.min(base, Math.max(0, cents(eligible)));
  const raw = promo.type === 'amount' ? Number(promo.value) : target * Number(promo.value) / 100;
  const discount = Math.min(target, cents(raw));
  return { subtotal: base, discount, total: Math.round((base - discount) * 100) / 100 };
}

/**
 * Cart items a promo may discount: all of them, only the course it is limited to (any language
 * edition), or, for an any-one-course code, the single most expensive course.
 */
export function eligibleItems(items, promo, bookIds = promo?.bookId ? [promo.bookId] : null) {
  if (promo?.bookId) return items.filter(item => bookIds.includes(item.id));
  if (promo?.oneBook && items.length) return [items.reduce((top, item) => (Number(item.price) > Number(top.price) ? item : top))];
  return items;
}

export function describePromo(promo) {
  if (!promo) return '';
  const off = promo.type === 'amount' ? `${formatMoney(promo.value)} off` : `${Number(promo.value)}% off`;
  if (promo.appliesTo === 'subscriptions') return promo.subTier ? `${off} ${TIER_NAMES[promo.subTier]} plans` : `${off} subscriptions`;
  if (promo.bookTitle) return `${off} “${promo.bookTitle}”`;
  return promo.oneBook ? `${off} one course` : off;
}
