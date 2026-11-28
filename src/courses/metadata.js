import { t, tn } from '../i18n.js';
export function normalizeObjectives(value) {
  if (!Array.isArray(value) || value.length > 20) {
    throw new Error('Learning objectives must be a list of at most 20 items.');
  }
  if (value.some(item => typeof item !== 'string' || item.length > 500)) {
    throw new Error('Each learning objective must be text no longer than 500 characters.');
  }
  return value.map(item => item.trim()).filter(Boolean);
}

/** A course can sit in several categories. The first one is its main category. */
export function normalizeCategories(input) {
  const list = Array.isArray(input) ? input : typeof input === 'string' ? [input] : [];
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const name = String(raw ?? '').trim();
    if (!name) continue;
    if (name.length > 80) throw new Error('Category names must be at most 80 characters.');
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  if (out.length > 8) throw new Error('A course can be in at most 8 categories.');
  return out;
}

/** Categories of a book in the app's shape, falling back to the single legacy category. */
export function categoriesOf(book) {
  if (Array.isArray(book?.categories) && book.categories.length) return book.categories;
  return book?.category ? [book.category] : [];
}

/** Expected study time in hours: empty for "not set", otherwise 0–1000 in steps of 0.5. */
export function normalizeHours(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 1000) throw new Error('Expected hours must be between 0 and 1000.');
  return Math.round(n * 2) / 2;
}

export function formatHours(hours) {
  const n = Number(hours);
  if (hours === null || hours === undefined || hours === '' || !Number.isFinite(n) || n <= 0) return '';
  if (n < 1) return t('{n} min', { n: Math.round(n * 60) });
  return tn(n, '{n} hour', '{n} hours', { n: Number.isInteger(n) ? n : n.toFixed(1) });
}
