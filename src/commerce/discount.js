/*
 * Book discounts. A book stores the price it is sold at (`price`) and, while it is on sale,
 * its regular price (`was`, column list_price). Checkout always charges `price`, so a
 * discount is applied everywhere at once; `was` only adds the struck-through old price.
 */
const cents = value => Math.round(Number(value) * 100) / 100;

/** The price after a discount. mode: 'none' | 'price' (new price) | 'percent'. */
export function salePrice(regular, mode, value) {
  const base = Math.max(0, cents(regular) || 0);
  const n = Number(value);
  if (mode === 'price' && Number.isFinite(n)) return Math.min(base, Math.max(0, cents(n)));
  if (mode === 'percent' && Number.isFinite(n)) return Math.max(0, cents(base * (1 - Math.min(100, Math.max(0, n)) / 100)));
  return base;
}

/** Fields to save for a book: { price, was }. `was` is null when there is no real discount. */
export function pricingFields(regular, mode, value) {
  const base = Math.max(0, cents(regular) || 0);
  const price = salePrice(base, mode, value);
  return { price, was: mode !== 'none' && price < base ? base : null };
}

/** Rebuild the editor state from a stored book. */
export function discountOf(book) {
  const price = Math.max(0, Number(book?.price) || 0);
  const was = Number(book?.was) || 0;
  if (!(was > price)) return { regular: price, mode: 'none', value: '' };
  const percent = (1 - price / was) * 100;
  const whole = Math.abs(percent - Math.round(percent)) < 0.05 && cents(was * (1 - Math.round(percent) / 100)) === cents(price);
  return whole ? { regular: was, mode: 'percent', value: Math.round(percent) } : { regular: was, mode: 'price', value: price };
}

/** Whole-number percentage off, or 0 when the book is not discounted. */
export function percentOff(book) {
  const price = Math.max(0, Number(book?.price) || 0);
  const was = Number(book?.was) || 0;
  return was > price ? Math.round((1 - price / was) * 100) : 0;
}

const MAX_PRICE = 100000;
/** Server check for a book's { price, was } before saving. A "was" not above the price is dropped. */
export function normalizePricing({ price, was } = {}) {
  const out = {};
  if (price !== undefined) {
    const n = Number(price);
    if (price === null || price === '' || !Number.isFinite(n) || n < 0 || n > MAX_PRICE) throw new Error(`The price must be a number from 0 to ${MAX_PRICE}.`);
    out.price = cents(n);
  }
  if (was !== undefined) {
    if (was === null || was === '') out.was = null;
    else {
      const n = Number(was);
      if (!Number.isFinite(n) || n < 0 || n > MAX_PRICE) throw new Error('The regular price before the discount must be a valid amount.');
      out.was = out.price !== undefined && cents(n) <= out.price ? null : cents(n);
    }
  }
  return out;
}
