/**
 * The rules an event must follow. Shared by the form (inline messages) and the server (the final
 * word). A draft may be incomplete; an event sent for review, or already public, must be complete.
 *
 * `normalizeEvent(input, { complete, now, confirmed })` returns the cleaned event or throws an Error
 * whose message is shown to the organizer. `eventProblems` returns every problem by field instead.
 */
import { CURRENCIES } from '../commerce/money.js';
import { SOCIAL_NETWORKS, socialUrl } from '../branding/site.js';
import { validTimeZone } from './time.js';
import { mapQuery } from './maps.js';

export const KINDS = ['tournament', 'simul', 'workshop', 'camp', 'meetup', 'online-arena'];
export const KIND_LABEL = {
  tournament: 'Tournament', simul: 'Simultaneous exhibition', workshop: 'Lecture or workshop', camp: 'Training camp',
  meetup: 'Casual meetup', 'online-arena': 'Online arena',
};
export const TIME_CONTROLS = ['classical', 'rapid', 'blitz', 'bullet', 'mixed'];
export const TIME_CONTROL_LABEL = { classical: 'Classical', rapid: 'Rapid', blitz: 'Blitz', bullet: 'Bullet', mixed: 'Mixed' };
export const RATED = ['fide', 'national', 'online', 'unrated'];
export const RATED_LABEL = { fide: 'FIDE rated', national: 'Nationally rated', online: 'Rated online', unrated: 'Unrated' };
export const MODES = ['in_person', 'online', 'hybrid'];
export const PLATFORMS = ['lichess', 'chesscom', 'zoom', 'meet', 'other'];
export const PLATFORM_LABEL = { lichess: 'Lichess', chesscom: 'Chess.com', zoom: 'Zoom', meet: 'Google Meet', other: 'Online' };
export const JOIN_MODES = ['register', 'external', 'contact', 'none'];
/** Ways to contact the organizer to join ("contact" join mode). */
export const JOIN_CONTACTS = ['whatsapp', 'facebook', 'instagram'];
/** How the rounds are paired. */
export const PAIRINGS = ['swiss', 'round_robin', 'double_round_robin', 'knockout', 'arena', 'team', 'other'];
export const PAIRING_LABEL = {
  swiss: 'Swiss system', round_robin: 'Round robin', double_round_robin: 'Double round robin', knockout: 'Knockout',
  arena: 'Arena', team: 'Team matches', other: 'Other',
};
/** Kinds of event that are played in rounds. */
export const ROUND_KINDS = new Set(['tournament', 'online-arena']);
/** Questions the organizer may add to the sign-up form (name, email and phone are always asked). */
export const FORM_FIELDS = ['fideId', 'lichess', 'chesscom', 'rating', 'ageGroup', 'club', 'note'];
export const FORM_FIELD_LABEL = {
  fideId: 'FIDE ID', lichess: 'Lichess username', chesscom: 'Chess.com username', rating: 'Rating', ageGroup: 'Age group', club: 'Club or school', note: 'Note to the organizer',
};
export const AGE_GROUPS = ['U8', 'U10', 'U12', 'U14', 'U16', 'U18', 'Adult', '50+'];
export const LIFECYCLE = ['scheduled', 'postponed', 'cancelled', 'finished'];
export const EVENT_SOCIALS = [...Object.keys(SOCIAL_NETWORKS), 'website'];
export const LIMITS = { gallery: 12, schedule: 30, prizes: 20 };
/** How many calendar years ahead an event may start. Keep in step with the date picker. */
export const YEARS_AHEAD = 5;

class FieldError extends Error {
  constructor(field, message) { super(message); this.field = field; }
}
const fail = (field, message) => { throw new FieldError(field, message); };

function text(value, field, label, max, { required = false } = {}) {
  const out = typeof value === 'string' ? value.trim() : value == null ? '' : String(value).trim();
  if (out.length > max) fail(field, `${label} can be at most ${max} characters.`);
  if (required && !out) fail(field, `Add the ${label.toLowerCase()}.`);
  return out;
}
function oneOf(value, list, field, label, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  if (!list.includes(value)) fail(field, `Choose a ${label.toLowerCase()} from the list.`);
  return value;
}
function httpsUrl(value, field, label, { required = false } = {}) {
  const raw = text(value, field, label, 1000);
  if (!raw) { if (required) fail(field, `Add the ${label.toLowerCase()}.`); return ''; }
  let url;
  try { url = new URL(raw); } catch { fail(field, `${label} must be a full https:// address.`); }
  if (url.protocol !== 'https:') fail(field, `${label} must start with https://.`);
  return url.href;
}
function mediaUrl(value, field, label) {
  const url = typeof value === 'string' ? value.trim() : '';
  if (!url) return '';
  if (url.length > 2000 || (!url.startsWith('/media/') && !/^https:\/\//i.test(url))) fail(field, `${label} must be an uploaded file or an https:// link.`);
  return url;
}
function instant(value, field, label) {
  if (value === undefined || value === null || value === '') return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) fail(field, `${label} is not a valid date.`);
  return date.toISOString();
}

/** The YouTube video id of a youtube.com or youtu.be link, or ''. */
export function youtubeId(link) {
  try {
    const url = new URL(link);
    if (/(^|\.)youtu\.be$/i.test(url.hostname)) return /^\/([\w-]{11})/.exec(url.pathname)?.[1] || '';
    if (!/(^|\.)youtube(-nocookie)?\.com$/i.test(url.hostname)) return '';
    return url.searchParams.get('v')?.match(/^[\w-]{11}$/)?.[0] || /^\/(embed|shorts|live)\/([\w-]{11})/.exec(url.pathname)?.[2] || '';
  } catch { return ''; }
}

function gallery(list) {
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list)) fail('gallery', 'The gallery must be a list.');
  if (list.length > LIMITS.gallery) fail('gallery', `The gallery can hold at most ${LIMITS.gallery} photos and videos.`);
  return list.map(item => {
    const type = item?.type;
    if (type === 'youtube') {
      const id = youtubeId(String(item.url || ''));
      if (!id) fail('gallery', 'That is not a YouTube video link.');
      return { type, url: `https://www.youtube.com/watch?v=${id}` };
    }
    if (type !== 'image' && type !== 'video') fail('gallery', 'Gallery items are photos, videos or YouTube links.');
    const url = mediaUrl(item.url, 'gallery', 'A gallery item');
    if (!url) fail('gallery', 'A gallery item has no file.');
    return { type, url };
  });
}

function rows(list, field, max, map) {
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list)) fail(field, 'This must be a list.');
  const kept = list.filter(row => row && Object.values(row).some(v => String(v ?? '').trim()));
  if (kept.length > max) fail(field, `At most ${max} rows.`);
  return kept.map(map);
}

function socials(input) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const out = {};
  for (const key of EVENT_SOCIALS) {
    if (!source[key]) continue;
    try {
      out[key] = key === 'website' ? httpsUrl(source[key], 'socials', 'Website') : socialUrl(key, source[key]);
    } catch (error) { fail('socials', error.message); }
  }
  return out;
}

/** WhatsApp, Facebook and Instagram to contact the organizer: a phone number or the page links. */
function joinContact(input) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const out = {};
  const number = phone(source.whatsapp, 'joinContact', 'WhatsApp number');
  if (number) {
    if (number.replace(/\D/g, '').length < 8) fail('joinContact', 'Write the WhatsApp number with the country code, for example +962 79 123 4567.');
    out.whatsapp = number;
  }
  for (const key of ['facebook', 'instagram']) {
    if (!source[key]) continue;
    let value = String(source[key]).trim();
    if (key === 'instagram' && /^@?[\w.]{1,30}$/.test(value)) value = `https://www.instagram.com/${value.replace(/^@/, '')}/`;
    if (value && !/^https?:\/\//i.test(value)) value = `https://${value}`;
    try { if (value) out[key] = socialUrl(key, value); } catch (error) { fail('joinContact', error.message); }
  }
  return out;
}

function email(value, field, label) {
  const out = text(value, field, label, 254);
  if (out && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out)) fail(field, `Enter a valid ${label.toLowerCase()}.`);
  return out;
}
function phone(value, field, label) {
  const out = text(value, field, label, 40);
  if (out && !/^\+?[0-9 ()-]{5,40}$/.test(out)) fail(field, `${label} may only contain digits, spaces, +, - and brackets.`);
  return out;
}

function clean(input, { complete = false, now = Date.now(), confirmed = 0 } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('title', 'Event details are missing.');
  const e = {};
  e.title = text(input.title, 'title', 'Title', 90, { required: true });
  if (e.title.length < 4) fail('title', 'The title needs at least 4 characters.');
  e.summary = text(input.summary, 'summary', 'Short summary', 160);
  // This event's own organizer name; empty shows the organizer profile's name.
  e.organizerName = text(input.organizerName, 'organizerName', 'Organizer name', 200);
  e.description = text(input.description, 'description', 'Description', 20000);
  e.rules = text(input.rules, 'rules', 'Rules', 20000);
  e.language = input.language === 'ar' ? 'ar' : 'en';
  e.kind = oneOf(input.kind, KINDS, 'kind', 'Kind of event', 'tournament');
  e.timeControl = oneOf(input.timeControl, TIME_CONTROLS, 'timeControl', 'Time control', '');
  e.timeControlDetail = text(input.timeControlDetail, 'timeControl', 'Time control detail', 40);
  e.rated = oneOf(input.rated, RATED, 'rated', 'Rating type', '');
  e.pairing = oneOf(input.pairing, PAIRINGS, 'pairing', 'Pairing system', '');
  const rounds = input.rounds === '' || input.rounds == null ? null : Number(input.rounds);
  if (rounds !== null && (!Number.isInteger(rounds) || rounds < 1 || rounds > 99)) fail('rounds', 'The number of rounds must be a whole number from 1 to 99.');
  e.rounds = rounds;
  e.roundsNote = text(input.roundsNote, 'roundsNote', 'How the rounds are played', 2000);

  e.timeZone = text(input.timeZone, 'timeZone', 'Time zone', 64) || 'UTC';
  if (!validTimeZone(e.timeZone)) fail('timeZone', 'Choose a time zone from the list.');
  e.startsAt = instant(input.startsAt, 'startsAt', 'The start');
  e.endsAt = instant(input.endsAt, 'endsAt', 'The end');
  e.registrationClosesAt = instant(input.registrationClosesAt, 'registrationClosesAt', 'The registration deadline');

  e.mode = oneOf(input.mode, MODES, 'mode', 'Format', 'in_person');
  e.country = text(input.country, 'country', 'Country', 2).toUpperCase();
  if (e.country && !/^[A-Z]{2}$/.test(e.country)) fail('country', 'Choose a country from the list.');
  e.city = text(input.city, 'city', 'City', 80);
  e.venue = text(input.venue, 'venue', 'Venue', 120);
  e.address = text(input.address, 'address', 'Address', 300);
  e.mapUrl = text(input.mapUrl, 'mapUrl', 'Map link', 1000);
  e.mapQuery = typeof input.mapQuery === 'string' ? input.mapQuery.trim().slice(0, 300) : '';
  if (e.mapUrl && !e.mapQuery) {
    const query = mapQuery(e.mapUrl);
    if (query === null && !/^https:\/\/(maps\.app\.goo\.gl|goo\.gl)\//i.test(e.mapUrl)) fail('mapUrl', 'Paste a Google Maps link, or type the address.');
    e.mapQuery = query || '';
  }
  e.onlinePlatform = oneOf(input.onlinePlatform, PLATFORMS, 'onlinePlatform', 'Platform', '');
  e.onlineUrl = httpsUrl(input.onlineUrl, 'onlineUrl', 'Online link');

  e.joinMode = oneOf(input.joinMode, JOIN_MODES, 'joinMode', 'Way to join', 'register');
  e.externalUrl = httpsUrl(input.externalUrl, 'externalUrl', 'Sign-up link');
  e.joinContact = joinContact(input.joinContact);
  e.showRegistered = input.showRegistered !== false;
  const max = input.maxParticipants === '' || input.maxParticipants == null ? null : Number(input.maxParticipants);
  if (max !== null && (!Number.isInteger(max) || max < 2 || max > 100000)) fail('maxParticipants', 'Max participants must be a whole number from 2 to 100,000.');
  if (max !== null && max < confirmed) fail('maxParticipants', `${confirmed} people are already registered: the limit can't be lower than that.`);
  e.maxParticipants = max;
  e.waitlist = Boolean(input.waitlist) && max !== null;
  const fields = Array.isArray(input.formFields) ? input.formFields : [];
  if (fields.some(f => !FORM_FIELDS.includes(f))) fail('formFields', 'Unknown sign-up question.');
  e.formFields = FORM_FIELDS.filter(f => fields.includes(f));
  e.eligibility = text(input.eligibility, 'eligibility', 'Who can play', 200);

  const price = input.price === '' || input.price == null ? 0 : Number(input.price);
  if (!Number.isFinite(price) || price < 0 || price > 1000000) fail('price', 'The entry fee must be 0 or more.');
  e.price = Math.round(price * 100) / 100;
  e.currency = text(input.currency, 'currency', 'Currency', 3).toUpperCase() || 'USD';
  if (!CURRENCIES.some(c => c.code === e.currency)) fail('currency', 'Choose a currency from the list.');
  e.paymentInfo = text(input.paymentInfo, 'paymentInfo', 'Payment instructions', 2000);

  e.prizes = rows(input.prizes, 'prizes', LIMITS.prizes, (row, i) => ({
    place: text(row.place, 'prizes', `Prize ${i + 1} place`, 60, { required: true }),
    reward: text(row.reward, 'prizes', `Prize ${i + 1} reward`, 120, { required: true }),
  }));
  e.prizeNote = text(input.prizeNote, 'prizes', 'Prize note', 300);
  e.schedule = rows(input.schedule, 'schedule', LIMITS.schedule, (row, i) => ({
    at: instant(row.at, 'schedule', `Schedule row ${i + 1} time`) || fail('schedule', `Add the time of schedule row ${i + 1}.`),
    title: text(row.title, 'schedule', `Schedule row ${i + 1}`, 120, { required: true }),
    note: text(row.note, 'schedule', `Schedule row ${i + 1} note`, 300),
  })).sort((a, b) => a.at.localeCompare(b.at));

  e.coverImage = mediaUrl(input.coverImage, 'coverImage', 'The poster');
  e.gallery = gallery(input.gallery);
  e.socials = socials(input.socials);
  e.contactEmail = email(input.contactEmail, 'contactEmail', 'Contact email');
  e.contactPhone = phone(input.contactPhone, 'contactPhone', 'Contact phone');
  e.status = oneOf(input.status, LIFECYCLE, 'status', 'Status', 'scheduled');

  // Relations between fields: these always hold, even in a draft, once both values are there.
  if (e.startsAt && e.endsAt && e.endsAt <= e.startsAt) fail('endsAt', 'The end must be after the start.');
  // Events can be planned up to YEARS_AHEAD calendar years ahead (in 2026: until the end of 2031).
  const lastYear = new Date().getUTCFullYear() + YEARS_AHEAD;
  if (e.startsAt && new Date(e.startsAt).getUTCFullYear() > lastYear) fail('startsAt', `Events can be planned up to the end of ${lastYear}.`);
  if (e.endsAt && new Date(e.endsAt).getUTCFullYear() > lastYear + 1) fail('endsAt', `Events can be planned up to the end of ${lastYear}.`);
  if (e.registrationClosesAt && e.startsAt && e.registrationClosesAt > e.startsAt) fail('registrationClosesAt', 'Registration must close before the event starts.');
  for (const row of e.schedule) {
    if (e.startsAt && e.endsAt && (row.at < new Date(new Date(e.startsAt).getTime() - 86400000).toISOString() || row.at > e.endsAt))
      fail('schedule', `"${row.title}" is outside the event's dates.`);
  }

  if (complete) {
    if (!e.startsAt) fail('startsAt', 'Add when the event starts.');
    if (!e.endsAt) fail('endsAt', 'Add when the event ends.');
    if (e.status === 'scheduled' && new Date(e.startsAt).getTime() < now) fail('startsAt', 'The start date is in the past.');
    if (e.mode !== 'online') {
      if (!e.country) fail('country', 'Choose the country.');
      if (!e.city) fail('city', 'Add the city.');
      if (!e.venue && !e.address) fail('venue', 'Add the venue or the address.');
    }
    if (e.mode !== 'in_person') {
      if (!e.onlinePlatform) fail('onlinePlatform', 'Choose where it is played online.');
      if (!e.onlineUrl && e.joinMode !== 'external') fail('onlineUrl', 'Add the link players use to join online.');
    }
    if (e.joinMode === 'external' && !e.externalUrl) fail('externalUrl', 'Add the link where people sign up.');
    if (e.joinMode === 'contact' && !Object.keys(e.joinContact).length) fail('joinContact', 'Add a WhatsApp number, or a Facebook or Instagram link, so people can reach you.');
    if (e.price > 0 && !e.paymentInfo) fail('paymentInfo', 'Explain how players pay the entry fee.');
    if (!e.summary) fail('summary', 'Add a one-line summary for the event card.');
  }
  return e;
}

export function normalizeEvent(input, options) {
  return clean(input, options);
}

/** { field: message } for the first problem found (the form shows it next to the field), or {}. */
export function eventProblem(input, options) {
  try { clean(input, options); return {}; } catch (error) { return { [error.field || 'title']: error.message }; }
}

/** Which form step each field lives on, so a step with a problem can be marked. */
export const FIELD_STEP = {
  title: 'basics', summary: 'basics', organizerName: 'basics', contactEmail: 'basics', contactPhone: 'basics', kind: 'basics', language: 'basics', timeControl: 'basics', rated: 'basics', pairing: 'basics', rounds: 'basics', roundsNote: 'basics',
  startsAt: 'when', endsAt: 'when', timeZone: 'when', mode: 'when', country: 'when', city: 'when', venue: 'when', address: 'when', mapUrl: 'when', onlinePlatform: 'when', onlineUrl: 'when',
  joinMode: 'join', externalUrl: 'join', joinContact: 'join', maxParticipants: 'join', formFields: 'join', eligibility: 'join', registrationClosesAt: 'join',
  price: 'money', currency: 'money', paymentInfo: 'money', prizes: 'money',
  description: 'details', rules: 'details', schedule: 'details', status: 'details',
  coverImage: 'media', gallery: 'media', socials: 'media',
};

/**
 * A sign-up: name, email and phone always; the organizer's extra questions as asked.
 * `manual`: someone the organizer adds by hand, where only the name is needed.
 */
export function normalizeRegistration(input, formFields = [], { manual = false } = {}) {
  const src = input && typeof input === 'object' ? input : {};
  const out = {
    name: text(src.name, 'name', 'Name', 100, { required: true }),
    email: email(src.email, 'email', 'Email'),
    phone: phone(src.phone, 'phone', 'Phone'),
    answers: {},
  };
  if (!out.email && !manual) fail('email', 'Add your email.');
  if (!out.phone && !manual) fail('phone', 'Add your phone number.');
  const answers = src.answers && typeof src.answers === 'object' ? src.answers : {};
  for (const field of formFields) {
    if (field === 'rating') {
      const value = answers.rating === '' || answers.rating == null ? '' : Number(answers.rating);
      if (value !== '' && (!Number.isInteger(value) || value < 0 || value > 3500)) fail('rating', 'Rating must be a number from 0 to 3500.');
      if (value !== '') out.answers.rating = value;
    } else if (field === 'ageGroup') {
      if (answers.ageGroup) out.answers.ageGroup = oneOf(answers.ageGroup, AGE_GROUPS, 'ageGroup', 'Age group', '');
    } else if (field === 'fideId') {
      const value = text(answers.fideId, 'fideId', 'FIDE ID', 12);
      if (value && !/^\d{3,12}$/.test(value)) fail('fideId', 'A FIDE ID is digits only.');
      if (value) out.answers.fideId = value;
    } else {
      const value = text(answers[field], field, FORM_FIELD_LABEL[field], field === 'note' ? 500 : 60);
      if (value) out.answers[field] = value;
    }
  }
  return out;
}

/** A URL-friendly name from the title: "Amman Open 2026" → "amman-open-2026". Arabic letters stay. */
export function slugify(title) {
  return String(title || '').toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '') || 'event';
}
