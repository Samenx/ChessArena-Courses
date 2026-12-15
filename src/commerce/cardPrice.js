/**
 * Card prices. Paddle cannot charge Jordanian dinars, so cards are charged in US dollars. The same
 * functions run on the server (what is charged) and in the browser (what the button says).
 * All results are in whole US cents.
 */

/** US dollars for one unit of the site currency. The dinar is pegged at 0.709 to the dollar. Other currencies: no card payments. */
const USD_RATES = { USD: 1, JOD: 1 / 0.709 };
/** Paddle refuses to charge less than this. */
export const MIN_CARD_CENTS = 70;

export const cardCurrencySupported = code => Object.hasOwn(USD_RATES, code);
export const usdCents = (amount, code) => Math.round(Math.round(Number(amount || 0) * 100) * USD_RATES[code]);

/** "$148.94", kept in one piece inside an Arabic sentence. */
export const cardPriceText = cents => `\u2066$${(cents / 100).toFixed(2)}\u2069`;

/**
 * Prices a purchase: `items` [{ id, title, price }] and `discount` in the site currency. The discount
 * comes off the items in `eligible` (ids; all when null). Returns { lines: [{ id, title, list, cents }],
 * subtotal, discount, total }, where the lines' `cents` add up to `total` exactly.
 */
export function cardQuote(items, { discount = 0, code, eligible = null }) {
  const lines = items.map(item => { const list = usdCents(item.price, code); return { id: item.id, title: item.title, list, cents: list }; });
  const subtotal = lines.reduce((sum, line) => sum + line.list, 0);
  const covered = lines.filter(line => !eligible || eligible.includes(line.id));
  const base = covered.reduce((sum, line) => sum + line.list, 0);
  const off = Math.min(base, usdCents(discount, code));
  let left = off;
  for (const line of covered) {
    const share = base ? Math.floor(off * line.list / base) : 0;
    line.cents -= share; left -= share;
  }
  // the cents lost to rounding
  for (const line of covered) { const take = Math.min(left, line.cents); line.cents -= take; left -= take; }
  return { lines, subtotal, discount: off, total: subtotal - off };
}
