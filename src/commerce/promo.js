/* Promo codes: admin input validation and price calculation, shared by the server and the cart. */

export function normalizePromoCode(value) {
  const code = String(value || '').trim().toUpperCase();
  if (!/^[A-Z0-9_-]{3,40}$/.test(code)) throw new Error('A promo code is 3–40 letters, digits, - or _.');
  return code;
}

/** Validate what an admin typed. Returns the row to store. */
export function normalizePromoInput(input = {}) {
  const code = normalizePromoCode(input.code);
  const type = input.type === 'amount' ? 'amount' : 'percent';
  const value = Math.round(Number(input.value) * 100) / 100;
  if (!Number.isFinite(value) || value <= 0) throw new Error('The discount must be more than zero.');
  if (type === 'percent' && value > 100) throw new Error('A percentage discount can be at most 100%.');
  if (type === 'amount' && value > 100000) throw new Error('The discount amount is too large.');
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
  return { code, type, value, expiresAt, maxUses, active: input.active !== false };
}

/** Why a stored promo cannot be used right now, or '' when it can. */
export function promoProblem(promo, now = new Date()) {
  if (!promo) return 'That promo code does not exist.';
  if (promo.active === false) return 'That promo code is no longer active.';
  if (promo.expiresAt && new Date(promo.expiresAt) <= now) return 'That promo code has expired.';
  if (promo.maxUses && Number(promo.usedCount || 0) >= Number(promo.maxUses)) return 'That promo code has been fully used.';
  return '';
}

/** Discount for a subtotal (in dollars, rounded to cents). Never more than the subtotal. */
export function applyPromo(subtotal, promo) {
  const base = Math.max(0, Math.round(Number(subtotal || 0) * 100) / 100);
  if (!promo) return { subtotal: base, discount: 0, total: base };
  const raw = promo.type === 'amount' ? Number(promo.value) : base * Number(promo.value) / 100;
  const discount = Math.min(base, Math.round(raw * 100) / 100);
  return { subtotal: base, discount, total: Math.round((base - discount) * 100) / 100 };
}

export function describePromo(promo) {
  if (!promo) return '';
  return promo.type === 'amount' ? `$${Number(promo.value).toFixed(2)} off` : `${Number(promo.value)}% off`;
}
