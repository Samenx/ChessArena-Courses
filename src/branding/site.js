/*
 * Site-wide appearance (backgrounds for the whole application, the top bar and the footer)
 * and the footer's content (about text, contact details, social links, link columns).
 * Home page sections (hero, course shelf, …) keep their own backgrounds in the page builder.
 * Shared by the admin editor (client) and the settings API (server).
 */
const HEX = /^#[0-9a-f]{6}$/i;

function colour(value) { return typeof value === 'string' && HEX.test(value) ? value.toLowerCase() : ''; }
function clamp(value, min, max, fallback) { const n = Number(value); return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback; }
function media(value, label) {
  const url = typeof value === 'string' ? value.trim() : '';
  if (url.length > 2000 || (url && !url.startsWith('/media/') && !/^https:\/\//i.test(url))) throw new Error(`${label} must be an uploaded file or an HTTPS link.`);
  return url;
}
function text(value, label, max) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new Error(`${label} must be text.`);
  const trimmed = value.trim();
  if (trimmed.length > max) throw new Error(`${label} must be at most ${max} characters.`);
  return trimmed;
}
function object(input) { return input && typeof input === 'object' && !Array.isArray(input) ? input : {}; }

// ---------------------------------------------------------------- appearance

/** The areas an admin can restyle, with what each one supports. */
export const APPEARANCE_AREAS = {
  page: { label: 'Whole application', hint: 'Behind every page. A light veil keeps text readable over an image.', image: true, darkColour: true, text: false },
  nav: { label: 'Top bar', hint: 'The bar with the logo and menu.', image: false, darkColour: true, text: true },
  footer: { label: 'Footer', hint: 'The bottom of every page.', image: true, darkColour: true, text: true },
};

export const DEFAULT_APPEARANCE = Object.freeze({
  page: { background: '', darkBackground: '', backgroundImage: '', veil: 55, fixed: true },
  nav: { background: '', darkBackground: '', color: '' },
  footer: { background: '', darkBackground: '', backgroundImage: '', veil: 40, color: '' },
});

export function normalizeAppearance(input = {}) {
  const a = object(input);
  const page = object(a.page), nav = object(a.nav), footer = object(a.footer);
  return {
    page: {
      background: colour(page.background), darkBackground: colour(page.darkBackground),
      backgroundImage: media(page.backgroundImage, 'Application background image'),
      veil: clamp(page.veil, 0, 95, DEFAULT_APPEARANCE.page.veil), fixed: page.fixed !== false,
    },
    nav: { background: colour(nav.background), darkBackground: colour(nav.darkBackground), color: colour(nav.color) },
    footer: {
      background: colour(footer.background), darkBackground: colour(footer.darkBackground),
      backgroundImage: media(footer.backgroundImage, 'Footer background image'),
      veil: clamp(footer.veil, 0, 95, DEFAULT_APPEARANCE.footer.veil), color: colour(footer.color),
    },
  };
}

/** CSS custom properties for the app root. Colours depend on the active theme. */
export function appearanceVars(appearance, dark = false) {
  const a = appearance || DEFAULT_APPEARANCE;
  const pick = area => (dark ? area?.darkBackground : area?.background) || '';
  const vars = {};
  const pageBg = pick(a.page), navBg = pick(a.nav), footBg = pick(a.footer);
  if (pageBg) vars['--app-bg'] = pageBg;
  if (a.page?.backgroundImage) { vars['--app-image'] = `url("${a.page.backgroundImage.replace(/"/g, '%22')}")`; vars['--app-veil'] = `${a.page.veil}%`; }
  if (navBg) vars['--nav-bg'] = navBg;
  if (a.nav?.color) vars['--nav-ink'] = a.nav.color;
  if (footBg) vars['--foot-bg'] = footBg;
  if (a.footer?.backgroundImage) { vars['--foot-image'] = `url("${a.footer.backgroundImage.replace(/"/g, '%22')}")`; vars['--foot-veil'] = `${a.footer.veil}%`; }
  if (a.footer?.color) vars['--foot-ink'] = a.footer.color;
  return vars;
}

// ---------------------------------------------------------------- footer

export const SOCIAL_NETWORKS = {
  facebook: { label: 'Facebook', host: /(^|\.)(facebook\.com|fb\.com|fb\.me)$/i },
  instagram: { label: 'Instagram', host: /(^|\.)instagram\.com$/i },
  youtube: { label: 'YouTube', host: /(^|\.)(youtube\.com|youtu\.be)$/i },
  tiktok: { label: 'TikTok', host: /(^|\.)tiktok\.com$/i },
  x: { label: 'X (Twitter)', host: /(^|\.)(x\.com|twitter\.com)$/i },
  whatsapp: { label: 'WhatsApp', host: /(^|\.)(wa\.me|whatsapp\.com)$/i },
};

export const FOOTER_LINKS = {
  store: 'All courses', events: 'Chess events', pricing: 'Pricing', start: 'Getting started', library: 'My library', review: 'Practice',
  help: 'Help and support', report: 'Report a problem', signup: 'Create an account', signin: 'Sign in',
};

export const DEFAULT_FOOTER = Object.freeze({
  about: 'Interactive chess courses: read the idea, then play the move yourself. Every lesson answers your moves the way a good coach would.',
  phone: '0770601798',
  email: '',
  address: '',
  socials: {
    facebook: 'https://www.facebook.com/profile.php?id=61596560513247',
    instagram: 'https://www.instagram.com/chessarenajo/',
    youtube: '', tiktok: '', x: '', whatsapp: '',
  },
  columns: [
    { title: 'Learn', links: ['store', 'events', 'pricing', 'start', 'library', 'review'] },
    { title: 'Help', links: ['help', 'report'] },
  ],
  copyright: '',
});

export function socialUrl(key, value) {
  const url = text(value, `${SOCIAL_NETWORKS[key].label} link`, 500);
  if (!url) return '';
  let parsed;
  try { parsed = new URL(url); } catch { throw new Error(`${SOCIAL_NETWORKS[key].label} link must be a full https:// address.`); }
  if (parsed.protocol !== 'https:') throw new Error(`${SOCIAL_NETWORKS[key].label} link must start with https://.`);
  if (!SOCIAL_NETWORKS[key].host.test(parsed.hostname)) throw new Error(`The ${SOCIAL_NETWORKS[key].label} link should point to ${SOCIAL_NETWORKS[key].label}.`);
  return parsed.href;
}

export function normalizeFooter(input) {
  const f = input === undefined ? DEFAULT_FOOTER : object(input);
  const phone = text(f.phone, 'Phone number', 40);
  if (phone && !/^\+?[0-9 ()-]{5,40}$/.test(phone)) throw new Error('The phone number may only contain digits, spaces, +, - and brackets.');
  const email = text(f.email, 'Footer email', 254);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid footer email address.');
  const socials = {};
  for (const key of Object.keys(SOCIAL_NETWORKS)) socials[key] = socialUrl(key, object(f.socials)[key]);
  const columns = Array.isArray(f.columns) ? f.columns : DEFAULT_FOOTER.columns;
  if (columns.length > 4) throw new Error('The footer can have at most 4 link columns.');
  return {
    about: text(f.about, 'Footer description', 600),
    phone, email,
    address: text(f.address, 'Address', 200),
    socials,
    columns: columns.map((column, i) => ({
      title: text(column?.title, `Footer column ${i + 1} heading`, 60),
      links: (Array.isArray(column?.links) ? column.links : []).filter(link => Object.hasOwn(FOOTER_LINKS, link)).slice(0, 8),
    })),
    copyright: text(f.copyright, 'Copyright line', 200),
  };
}

/** A tel: link for a local or international number. Jordanian local numbers (07…) get +962. */
export function telHref(phone) {
  const digits = String(phone || '').replace(/[^0-9+]/g, '');
  if (!digits) return '';
  if (digits.startsWith('+')) return `tel:${digits}`;
  if (digits.startsWith('00')) return `tel:+${digits.slice(2)}`;
  if (/^07\d{8}$/.test(digits)) return `tel:+962${digits.slice(1)}`;
  return `tel:${digits}`;
}
