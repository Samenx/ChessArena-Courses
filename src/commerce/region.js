/**
 * Where the visitor is, as far as the browser says: the time zone first, then the language region.
 * It decides which currency prices start in, and whether CliQ (a Jordanian bank transfer) is offered.
 * It is a guess for convenience, never a security check: the server does not rely on it.
 */
const ZONES = {
  'Asia/Amman': 'JO', 'Asia/Riyadh': 'SA', 'Asia/Dubai': 'AE', 'Asia/Qatar': 'QA', 'Asia/Bahrain': 'BH', 'Asia/Muscat': 'OM',
  'Asia/Kuwait': 'KW', 'Africa/Cairo': 'EG', 'Europe/Istanbul': 'TR', 'Europe/London': 'GB',
};
const EURO_ZONES = /^Europe\/(Berlin|Paris|Madrid|Rome|Amsterdam|Brussels|Vienna|Dublin|Lisbon|Athens|Helsinki|Luxembourg|Malta|Bratislava|Ljubljana|Tallinn|Riga|Vilnius|Zagreb)$/;
const CURRENCY_OF = { JO: 'JOD', SA: 'SAR', AE: 'AED', QA: 'QAR', BH: 'BHD', OM: 'OMR', KW: 'KWD', EG: 'EGP', TR: 'TRY', GB: 'GBP', CA: 'CAD', AU: 'AUD', EU: 'EUR' };

/** A two-letter country, 'EU' for the euro area, or '' when unknown. */
export function detectCountry(zone, languages) {
  let tz = zone;
  if (tz === undefined) { try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { tz = ''; } }
  if (ZONES[tz]) return ZONES[tz];
  if (EURO_ZONES.test(tz || '')) return 'EU';
  if (/^Australia\//.test(tz || '')) return 'AU';
  if (/^America\/(Toronto|Vancouver|Edmonton|Winnipeg|Halifax|St_Johns|Regina)$/.test(tz || '')) return 'CA';
  if (tz) return '';
  const list = languages ?? (typeof navigator !== 'undefined' ? navigator.languages || [navigator.language] : []);
  for (const tag of list || []) { const region = /-([A-Za-z]{2})$/.exec(tag || '')?.[1]?.toUpperCase(); if (region) return CURRENCY_OF[region] ? region : ''; }
  return '';
}

/** The currency a visitor in this country starts with: their own where we list it, else US dollars. */
export const currencyForCountry = country => CURRENCY_OF[country] || 'USD';

/** True for a visitor in Jordan. CliQ needs a Jordanian bank account. */
export const inJordan = () => detectCountry() === 'JO';

const KEY = 'chessarena.currency';
/** The visitor's own choice (a code), or '' while they leave it to the country. */
export function savedCurrency() { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } }
export function saveCurrency(code) { try { if (code) localStorage.setItem(KEY, code); else localStorage.removeItem(KEY); } catch { /* private mode */ } }
