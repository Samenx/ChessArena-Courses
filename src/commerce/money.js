/*
 * The site currency. Prices are stored as plain numbers; this decides how they are labelled
 * everywhere (shelf, course page, cart, Studio). Changing it does not convert any price.
 */

export const CURRENCIES = [
  { code: 'USD', name: 'US dollar', symbol: '$', position: 'before' },
  { code: 'JOD', name: 'Jordanian dinar', symbol: 'JD', position: 'after' },
  { code: 'EUR', name: 'Euro', symbol: '€', position: 'before' },
  { code: 'GBP', name: 'British pound', symbol: '£', position: 'before' },
  { code: 'SAR', name: 'Saudi riyal', symbol: 'SAR', position: 'after' },
  { code: 'AED', name: 'UAE dirham', symbol: 'AED', position: 'after' },
  { code: 'KWD', name: 'Kuwaiti dinar', symbol: 'KD', position: 'after' },
  { code: 'QAR', name: 'Qatari riyal', symbol: 'QAR', position: 'after' },
  { code: 'BHD', name: 'Bahraini dinar', symbol: 'BD', position: 'after' },
  { code: 'OMR', name: 'Omani rial', symbol: 'OMR', position: 'after' },
  { code: 'EGP', name: 'Egyptian pound', symbol: 'EGP', position: 'after' },
  { code: 'TRY', name: 'Turkish lira', symbol: '₺', position: 'before' },
  { code: 'CAD', name: 'Canadian dollar', symbol: 'CA$', position: 'before' },
  { code: 'AUD', name: 'Australian dollar', symbol: 'A$', position: 'before' },
];

export const DEFAULT_CURRENCY = { code: 'USD', symbol: '$', position: 'before' };

/** Validate a currency setting from the admin. */
export function normalizeCurrency(input) {
  if (!input || typeof input !== 'object') return { ...DEFAULT_CURRENCY };
  const code = String(input.code || '').trim().toUpperCase();
  const known = CURRENCIES.find(item => item.code === code);
  if (!known) throw new Error('Choose a currency from the list.');
  const symbol = typeof input.symbol === 'string' && input.symbol.trim() ? input.symbol.trim().slice(0, 6) : known.symbol;
  const position = input.position === 'after' ? 'after' : input.position === 'before' ? 'before' : known.position;
  return { code, symbol, position };
}

let current = { ...DEFAULT_CURRENCY };

/** Set by the app once settings load (and after the admin saves), before pages render prices. */
export function setCurrency(currency) {
  try { current = normalizeCurrency(currency); } catch { current = { ...DEFAULT_CURRENCY }; }
}
export const currentCurrency = () => current;

/**
 * What visitors see. Prices are stored in the site currency; a visitor can read them in another currency instead.
 * Units of each currency for one US dollar. Pegged currencies are exact; the others are rounded rates, only for
 * showing prices: card payments are always charged in US dollars (see cardPrice.js). Edit a rate here when it drifts.
 */
export const RATES_PER_USD = {
  USD: 1, JOD: 0.709, SAR: 3.75, AED: 3.6725, QAR: 3.64, BHD: 0.376, OMR: 0.3845,
  KWD: 0.307, EUR: 0.92, GBP: 0.79, EGP: 50, TRY: 40, CAD: 1.37, AUD: 1.52,
};
/** Currencies that read better as whole numbers. */
const WHOLE = new Set(['EGP', 'TRY']);

let display = null;
/** The currency this visitor reads prices in (a code), or null for the site currency. The Studio always uses null. */
export function setDisplayCurrency(code) {
  const known = CURRENCIES.find(item => item.code === code);
  display = known && known.code !== current.code && RATES_PER_USD[known.code] && RATES_PER_USD[current.code] ? known : null;
}
export const displayCurrency = () => display || current;

/** A currency by its code: the site's own way of writing it, or the usual one. For orders paid in another currency. */
export const currencyOf = code => (!code || code === current.code ? current : CURRENCIES.find(item => item.code === code) || { code, symbol: code, position: 'after' });

/** "$19.99" or "19.99 JD". */
export function formatMoney(amount, currency = current) {
  // only the site's own prices are converted; an order paid in another currency keeps its own
  if (display && currency.code === current.code) {
    const converted = Number(amount || 0) / RATES_PER_USD[current.code] * RATES_PER_USD[display.code];
    const value = WHOLE.has(display.code) ? String(Math.round(converted)) : (Math.round(converted * 100) / 100).toFixed(2);
    return display.position === 'after' ? `${value} ${display.symbol}` : `${display.symbol}${value}`;
  }
  const value = (Math.round(Number(amount || 0) * 100) / 100).toFixed(2);
  return currency.position === 'after' ? `${value} ${currency.symbol}` : `${currency.symbol}${value}`;
}
