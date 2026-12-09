/**
 * Organizer profiles: who runs an event. One per user; a person or a club, academy or federation.
 */
import { SOCIAL_NETWORKS, socialUrl } from '../branding/site.js';

export const ORGANIZER_TYPES = ['person', 'club', 'academy', 'federation', 'school', 'company'];
export const ORGANIZER_TYPE_LABEL = {
  person: 'Individual organizer', club: 'Chess club', academy: 'Chess academy', federation: 'Federation', school: 'School', company: 'Company',
};
/** Handles that would clash with site addresses or mislead people. */
const RESERVED = new Set(['admin', 'administrator', 'chess-arena', 'chessarena', 'support', 'help', 'official', 'staff', 'mine', 'new', 'me', 'events', 'organizers', 'api', 'studio', 'moderator']);

const fail = (field, message) => { const error = new Error(message); error.field = field; throw error; };
function text(value, field, label, max, required = false) {
  const out = typeof value === 'string' ? value.trim() : '';
  if (out.length > max) fail(field, `${label} can be at most ${max} characters.`);
  if (required && !out) fail(field, `Add the ${label.toLowerCase()}.`);
  return out;
}

/** "Amman Chess Club" → "amman-chess-club" (latin letters, digits, hyphens). */
export function handleFrom(name) {
  const base = String(name || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/, '');
  return base.length >= 3 ? base : `organizer${base ? `-${base}` : ''}`;
}

export function validHandle(handle) {
  return typeof handle === 'string' && /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/.test(handle) && !handle.includes('--') && !RESERVED.has(handle);
}

export function normalizeOrganizer(input) {
  const src = input && typeof input === 'object' ? input : {};
  const out = {};
  out.name = text(src.name, 'name', 'Organizer name', 80, true);
  if (out.name.length < 2) fail('name', 'The organizer name needs at least 2 characters.');
  out.handle = text(src.handle, 'handle', 'Profile address', 30).toLowerCase();
  if (out.handle && !validHandle(out.handle)) fail('handle', 'The profile address may use 3–30 lowercase letters, digits and single hyphens, and some words are reserved.');
  out.type = ORGANIZER_TYPES.includes(src.type) ? src.type : 'person';
  out.bio = text(src.bio, 'bio', 'About', 1500);
  const logo = typeof src.logo === 'string' ? src.logo.trim() : '';
  if (logo && (logo.length > 2000 || (!logo.startsWith('/media/') && !/^https:\/\//i.test(logo)))) fail('logo', 'The logo must be an uploaded image.');
  out.logo = logo;
  out.country = text(src.country, 'country', 'Country', 2).toUpperCase();
  if (out.country && !/^[A-Z]{2}$/.test(out.country)) fail('country', 'Choose a country from the list.');
  out.city = text(src.city, 'city', 'City', 80);
  out.contactEmail = text(src.contactEmail, 'contactEmail', 'Contact email', 254);
  if (out.contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.contactEmail)) fail('contactEmail', 'Enter a valid contact email.');
  out.contactPhone = text(src.contactPhone, 'contactPhone', 'Contact phone', 40);
  if (out.contactPhone && !/^\+?[0-9 ()-]{5,40}$/.test(out.contactPhone)) fail('contactPhone', 'The phone may only contain digits, spaces, +, - and brackets.');
  const site = text(src.website, 'website', 'Website', 500);
  if (site) {
    let url;
    try { url = new URL(site); } catch { fail('website', 'The website must be a full https:// address.'); }
    if (url.protocol !== 'https:') fail('website', 'The website must start with https://.');
    out.website = url.href;
  } else out.website = '';
  const socials = src.socials && typeof src.socials === 'object' ? src.socials : {};
  out.socials = {};
  for (const key of Object.keys(SOCIAL_NETWORKS)) {
    if (!socials[key]) continue;
    try { out.socials[key] = socialUrl(key, socials[key]); } catch (error) { fail('socials', error.message); }
  }
  return out;
}
