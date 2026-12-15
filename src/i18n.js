let ar = {};
let PATTERNS = [];
let counted = text => text; // puts Arabic nouns in the form their number asks for
export const setArabic = (phrases, patterns, count = counted) => { ar = phrases; PATTERNS = patterns; counted = count; };
/** Fetch the Arabic phrases (about 200 KB). Await it before showing the page in Arabic. */
export const loadArabic = () => import('./i18n.arabic.js');

/** Fill {name} placeholders. */
const fill = (text, params) => (params ? String(text).replace(/\{(\w+)\}/g, (m, key) => (params[key] ?? m)) : text);

/**
 * Translate a phrase. Unknown text (an author's own words) comes back unchanged.
 * Phrases with variable parts use placeholders: t('{n} lessons', { n: 4 }).
 * Messages that arrive whole from the server are matched against AR_PATTERNS.
 */
export function translate(value, language = 'en', params) {
  if (language !== 'ar' || typeof value !== 'string') return fill(value, params);
  if (ar[value]) return params ? counted(fill(ar[value], params)) : ar[value];
  for (const [pattern, replacement] of PATTERNS) if (pattern.test(value)) return counted(value.replace(pattern, replacement));
  return fill(value, params);
}

/** Translate using the document's current language; safe to call from any component. */
export function t(value, params) {
  const language = typeof document !== 'undefined' && document.documentElement.lang === 'ar' ? 'ar' : 'en';
  return translate(value, language, params);
}

/** Pick the singular or plural phrase, then translate it. Arabic uses its own wording for 1, 2 and many. */
export function tn(count, one, many, params = {}) {
  return t(Number(count) === 1 ? one : many, { n: count, ...params });
}

export function directionFor(language) {
  return language === 'ar' ? 'rtl' : 'ltr';
}

const AUTHORED_KEYS = new Set(['title', 'subtitle', 'text', 'body', 'label', 'caption', 'explanation', 'incorrectFeedback', 'hint', 'feedback', 'question', 'answer', 'about', 'prompt']);

/**
 * Translate the built-in default wording inside admin-editable content (home page, footer, FAQ).
 * Text the admin wrote themselves is not in the dictionary, so it is shown exactly as written.
 */
export function tDeep(value, key = '') {
  if (typeof value === 'string') return AUTHORED_KEYS.has(key) ? t(value) : value;
  if (Array.isArray(value)) return value.map(item => tDeep(item, key));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, tDeep(v, k)]));
  return value;
}
