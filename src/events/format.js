/** How events read on screen: dates in the event's own time zone, money in its own currency, countries by name. */
import { CURRENCIES } from '../commerce/money.js';
import { t, tn } from '../i18n.js';
import { KIND_LABEL, PAIRING_LABEL, TIME_CONTROL_LABEL, PLATFORM_LABEL } from './validate.js';
import { localTimeZone } from './time.js';

const lang = () => (typeof document !== 'undefined' && document.documentElement.lang === 'ar' ? 'ar' : 'en-GB');

function format(iso, zone, options) {
  if (!iso) return '';
  try { return new Intl.DateTimeFormat(lang(), { timeZone: zone || 'UTC', ...options }).format(new Date(iso)); } catch { return ''; }
}

/** The tear-off date on a card: { day: '20', month: 'Dec', weekday: 'Sat', year: '2026', otherYear }, in the event's zone. */
export function dateBlock(event) {
  return {
    day: format(event.startsAt, event.timeZone, { day: 'numeric' }),
    month: format(event.startsAt, event.timeZone, { month: 'short' }),
    weekday: format(event.startsAt, event.timeZone, { weekday: 'short' }),
    year: format(event.startsAt, event.timeZone, { year: 'numeric' }),
    // Another year than this one: the card shows the year in place of the weekday.
    otherYear: Boolean(event.startsAt) && format(event.startsAt, event.timeZone, { year: 'numeric' }) !== format(new Date().toISOString(), event.timeZone, { year: 'numeric' }),
  };
}

export const sameDay = (a, b, zone) => format(a, zone, { year: 'numeric', month: 'numeric', day: 'numeric' }) === format(b, zone, { year: 'numeric', month: 'numeric', day: 'numeric' });

/** "Sat 20 Dec 2026 · 10:00–18:00" or "20–22 Dec 2026", in the event's time zone. */
export function dateRange(event, zone = event.timeZone) {
  if (!event.startsAt) return t('Date to be announced');
  const time = iso => format(iso, zone, { hour: '2-digit', minute: '2-digit' });
  if (!event.endsAt || sameDay(event.startsAt, event.endsAt, zone)) {
    return `${format(event.startsAt, zone, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · ${time(event.startsAt)}${event.endsAt ? `–${time(event.endsAt)}` : ''}`;
  }
  return `${format(event.startsAt, zone, { day: 'numeric', month: 'short' })} – ${format(event.endsAt, zone, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

export function shortDate(event) {
  return format(event.startsAt, event.timeZone, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** A time in the event's zone, e.g. for schedule rows: "Sat 10:00". */
export function timeOf(iso, zone, withDay = false) {
  return format(iso, zone, withDay ? { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' } : { hour: '2-digit', minute: '2-digit' });
}

/** True when the viewer's clock differs from the event's at the start, so "your time" is worth showing. */
export function differentZone(event) {
  if (!event.startsAt) return false;
  const here = localTimeZone();
  return format(event.startsAt, here, { hour: 'numeric', minute: 'numeric', day: 'numeric' }) !== format(event.startsAt, event.timeZone, { hour: 'numeric', minute: 'numeric', day: 'numeric' });
}
export const viewerZone = () => localTimeZone();

/** "City name" of a zone for labels: "Asia/Amman" → "Amman". */
export const zoneCity = zone => String(zone || 'UTC').split('/').pop().replace(/_/g, ' ');

export function money(price, currency) {
  if (!Number(price)) return t('Free');
  const known = CURRENCIES.find(c => c.code === currency) || { symbol: currency, position: 'before' };
  const amount = Number(price).toLocaleString(lang() === 'ar' ? 'ar' : 'en', { maximumFractionDigits: 2 });
  return known.position === 'after' ? `${amount} ${known.symbol}` : `${known.symbol}${amount}`;
}

let names;
export function countryName(code) {
  if (!code) return '';
  try {
    names ||= {};
    names[lang()] ||= new Intl.DisplayNames([lang()], { type: 'region' });
    return names[lang()].of(code) || code;
  } catch { return code; }
}

/** 🇯🇴 from "JO". */
export const flag = code => (/^[A-Z]{2}$/.test(code || '') ? String.fromCodePoint(...[...code].map(c => 0x1f1a5 + c.charCodeAt(0))) : '');

/** Every country (ISO codes), sorted by name in the current language, for the pickers. */
export function allCountries() {
  const codes = 'AD AE AF AG AL AM AO AR AT AU AZ BA BB BD BE BF BG BH BI BJ BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FR GA GB GD GE GH GM GN GQ GR GT GW GY HK HN HR HT HU ID IE IN IQ IR IS IT JM JO JP KE KG KH KM KN KR KW KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MK ML MM MN MR MT MU MV MW MX MY MZ NA NE NG NI NL NO NP NZ OM PA PE PG PH PK PL PS PT PY QA RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS SV SY SZ TD TG TH TJ TL TM TN TO TR TT TW TZ UA UG US UY UZ VA VC VE VN YE ZA ZM ZW'.split(' ');
  return codes.map(code => ({ code, name: countryName(code) })).sort((a, b) => a.name.localeCompare(b.name, lang()));
}

/** "📍 Amman, Jordan" or "Lichess" or "Amman · and online". */
export function placeLine(event) {
  const where = [event.city, countryName(event.country)].filter(Boolean).join(t(', '));
  const online = PLATFORM_LABEL[event.onlinePlatform] ? t(PLATFORM_LABEL[event.onlinePlatform]) : t('Online');
  if (event.mode === 'online') return online;
  if (event.mode === 'hybrid') return `${where || t('Venue to be announced')} · ${t('and online')}`;
  return where || t('Venue to be announced');
}

export function kindLine(event) {
  const kind = t(KIND_LABEL[event.kind] || 'Event');
  const control = event.timeControl ? t(TIME_CONTROL_LABEL[event.timeControl]) : '';
  return [kind, [control, event.timeControlDetail].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
}

/** "Swiss system · 7 rounds", or '' when the organizer said neither. */
export function roundsLine(event) {
  const pairing = event.pairing ? t(PAIRING_LABEL[event.pairing] || '') : '';
  const rounds = Number(event.rounds) ? tn(Number(event.rounds), '{n} round', '{n} rounds') : '';
  return [pairing, rounds].filter(Boolean).join(' · ');
}

/** The chess piece that stands for each kind of event on posters without a picture. */
export const KIND_GLYPH = { tournament: 'king', simul: 'queen', workshop: 'bishop', camp: 'knight', meetup: 'pawn', 'online-arena': 'rook' };
