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

/** A currency by its code: the site's own way of writing it, or the usual one. For orders paid in another currency. */
export const currencyOf = code => (!code || code === current.code ? current : CURRENCIES.find(item => item.code === code) || { code, symbol: code, position: 'after' });

/** "$19.99" or "19.99 JD". */
export function formatMoney(amount, currency = current) {
  const value = (Math.round(Number(amount || 0) * 100) / 100).toFixed(2);
  return currency.position === 'after' ? `${value} ${currency.symbol}` : `${currency.symbol}${value}`;
}
