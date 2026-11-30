/**
 * Search and link-preview metadata. Crawlers and chat apps (WhatsApp, Facebook, X) read the HTML
 * without running the app, so each address gets its own title, description, image and canonical
 * link injected into index.html on the server. Also builds robots.txt and sitemap.xml.
 */
import { parsePath, titleFor } from '../../src/app/routes.js';
import { appUrl } from './mail.js';

const DESCRIPTIONS = {
  home: 'Interactive chess books: read the explanation, then play the move yourself.',
  store: 'Interactive chess courses on openings, tactics, strategy and endgames.',
  bots: 'Play a chess bot that learned one real player: their openings, habits, traps and mistakes.',
  start: 'Find the chess course that fits your level, and try a free lesson.',
  pricing: 'Free to start. Chess bot plans and courses, paid by CliQ with no card needed.',
  terms: 'The terms that apply when you use the site, buy a course or subscribe to the chess bots.',
  privacy: 'What personal data we collect, why, who receives it, and your rights.',
  refunds: 'When and how you can get a refund for a course or a chess bot subscription.',
};
const PRIVATE_VIEWS = new Set(['library', 'cart', 'account', 'review', 'editor', 'signin', 'signup', 'recover', 'reset']);

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

const clip = (text, max) => {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
};

const absolute = (value, origin) => (!value ? '' : /^https?:\/\//.test(value) ? value : `${origin}${value.startsWith('/') ? '' : '/'}${value}`);

/** Metadata for one address. `lookup` reads the database: { book(id), bot(token), brandName() }. */
export async function metaFor(pathname, search, lookup, origin = appUrl()) {
  const route = parsePath(pathname);
  const brandName = (await lookup.brandName()) || 'Chess Arena';
  const meta = {
    title: titleFor(route.view, { brandName }),
    description: DESCRIPTIONS[route.view] || DESCRIPTIONS.home,
    image: '',
    url: `${origin}${pathname === '/index.html' ? '/' : pathname}`,
    type: 'website',
    noindex: PRIVATE_VIEWS.has(route.view) || route.view === 'notfound',
  };
  if (route.view === 'home') meta.title = `${brandName} — ${DESCRIPTIONS.home.split(':')[0]}`;
  if ((route.view === 'product' || route.view === 'learn') && route.activeId) {
    const book = await lookup.book(route.activeId);
    if (book) {
      meta.title = `${book.title}${book.author ? ` — ${book.author}` : ''} · ${brandName}`;
      meta.description = clip(book.description, 200) || meta.description;
      meta.image = absolute(book.cover_image && book.cover_media_type !== 'video' ? book.cover_image : '', origin);
      meta.url = `${origin}/courses/${encodeURIComponent(book.id)}`;
      meta.type = 'book';
      meta.noindex = route.view === 'learn';
    } else meta.noindex = true;
  }
  const token = new URLSearchParams(search || '').get('bot');
  if (route.view === 'bots' && token) {
    const bot = await lookup.bot(token);
    if (bot) {
      meta.title = `Play ${bot.name} · ${brandName}`;
      meta.description = `A chess bot that plays like ${bot.username}, built from their real games.`;
      meta.noindex = true;
    }
  }
  return meta;
}

/** Writes the metadata into the page head, replacing the default title and description. */
export function injectMeta(html, meta) {
  const tags = [
    `<title>${escapeHtml(meta.title)}</title>`,
    `<meta name="description" content="${escapeHtml(meta.description)}" />`,
    `<link rel="canonical" href="${escapeHtml(meta.url)}" />`,
    `<meta property="og:title" content="${escapeHtml(meta.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
    `<meta property="og:type" content="${escapeHtml(meta.type)}" />`,
    `<meta property="og:url" content="${escapeHtml(meta.url)}" />`,
    meta.image && `<meta property="og:image" content="${escapeHtml(meta.image)}" />`,
    `<meta name="twitter:card" content="${meta.image ? 'summary_large_image' : 'summary'}" />`,
    meta.noindex && '<meta name="robots" content="noindex" />',
  ].filter(Boolean).join('\n    ');
  return html
    .replace(/<title>[\s\S]*?<\/title>\s*/i, '')
    .replace(/<meta name="description"[^>]*>\s*/i, '')
    .replace(/<\/head>/i, `    ${tags}\n  </head>`);
}

export function robotsTxt(origin = appUrl()) {
  return ['User-agent: *', 'Disallow: /studio', 'Disallow: /account', 'Disallow: /library', 'Disallow: /cart', 'Disallow: /review', 'Disallow: /learn/', 'Disallow: /api/', '', `Sitemap: ${origin}/sitemap.xml`, ''].join('\n');
}

/** `books`: [{ id, updated_at }] of published courses. */
export function sitemapXml(books, origin = appUrl()) {
  const entry = (loc, lastmod) => `  <url><loc>${escapeHtml(loc)}</loc>${lastmod ? `<lastmod>${new Date(lastmod).toISOString().slice(0, 10)}</lastmod>` : ''}</url>`;
  const urls = [entry(`${origin}/`), entry(`${origin}/courses`), entry(`${origin}/bots`), entry(`${origin}/pricing`), entry(`${origin}/get-started`), entry(`${origin}/terms`), entry(`${origin}/privacy`), entry(`${origin}/refunds`), ...books.map(book => entry(`${origin}/courses/${encodeURIComponent(book.id)}`, book.updated_at))];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}
