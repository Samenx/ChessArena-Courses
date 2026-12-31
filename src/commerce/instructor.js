/**
 * Instructors' books. A paid one is sold by the instructor on WhatsApp, and the store takes one fixed fee
 * per book. The earnings below are for sales made through the store before that: each instructor is owed a
 * share of what buyers paid, which the admin transfers by hand and records as a payout.
 */

/** The one-time fee for publishing a paid book, in US dollars. */
const FEE = 10;
export const BOOK_FEE = `$${FEE}`;
/** The fees of several books together. */
export const feesOf = books => `$${FEE * books}`;

/** A paid book bought from its instructor on WhatsApp, not from the store. */
export const soldByInstructor = book => Boolean(book?.byInstructor) && Number(book.price) > 0;

const cents = value => Math.round(Number(value || 0) * 100);

/**
 * What the buyer paid for each line of an order: the order's discount is spread over the lines it
 * covered (`eligibleIds`, or every line), in proportion to their price, with rounding cents taken from
 * the first lines. `items`: [{ id, price }]. Returns one amount per item, in the same order.
 */
export function splitPaid(items, discount = 0, eligibleIds = null) {
  const lines = items.map(item => ({ id: item.id, list: cents(item.price), paid: cents(item.price) }));
  const covered = lines.filter(line => !eligibleIds || eligibleIds.includes(line.id));
  const base = covered.reduce((sum, line) => sum + line.list, 0);
  const off = Math.min(base, Math.max(0, cents(discount)));
  let left = off;
  for (const line of covered) {
    const share = base ? Math.floor(off * line.list / base) : 0;
    line.paid -= share; left -= share;
  }
  for (const line of covered) { const take = Math.min(left, line.paid); line.paid -= take; left -= take; }
  return lines.map(line => line.paid / 100);
}

/** The instructor's part of an amount, rounded down to the cent so it never exceeds the share. */
export const earningOf = (paid, share) => Math.floor(cents(paid) * Number(share || 0) / 100) / 100;

/** A share typed by the admin: a percentage from 0 to 100, at most two decimals. */
export function normalizeShare(value) {
  const share = Number(value);
  if (value === '' || value === null || !Number.isFinite(share) || share < 0 || share > 100)
    throw new Error('The share must be a percentage from 0 to 100.');
  return Math.round(share * 100) / 100;
}

/** A transfer the admin records: { amount > 0, currency (3 letters), note }. */
export function normalizePayout(input = {}) {
  const amount = Math.round(Number(input.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) throw new Error('Enter the amount you sent, more than 0.');
  const currency = String(input.currency || '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error('Choose the currency of the transfer.');
  const note = String(input.note ?? '').trim();
  if (note.length > 300) throw new Error('The note can be at most 300 characters.');
  return { amount, currency, note };
}

/**
 * Totals per currency. `sales`: [{ currency, paid, earned }]; `payouts`: [{ currency, amount }].
 * Returns [{ currency, sales, revenue, earned, paidOut, owed }], biggest earnings first.
 */
export function earningTotals(sales, payouts = []) {
  const by = new Map();
  const row = currency => {
    if (!by.has(currency)) by.set(currency, { currency, sales: 0, revenue: 0, earned: 0, paidOut: 0, owed: 0 });
    return by.get(currency);
  };
  for (const sale of sales) {
    const r = row(sale.currency);
    r.sales += 1; r.revenue += cents(sale.paid); r.earned += cents(sale.earned);
  }
  for (const payout of payouts) row(payout.currency).paidOut += cents(payout.amount);
  return [...by.values()]
    .map(r => ({ ...r, revenue: r.revenue / 100, earned: r.earned / 100, paidOut: r.paidOut / 100, owed: (r.earned - r.paidOut) / 100 }))
    .sort((a, b) => b.earned - a.earned);
}
