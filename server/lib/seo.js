/**
 * Search and link-preview metadata. Crawlers and chat apps (WhatsApp, Facebook, X) read the HTML
 * without running the app, so each address gets, on the server:
 *   - its own title, description, share image, canonical link and English/Arabic alternates;
 *   - structured data (schema.org JSON-LD): the site and its name, and courses, events and Elodle;
 *   - a short readable version of the page inside #root (heading, summary, links), which the app
 *     replaces as soon as it starts, so search engines see real words and links on the first load.
 * Arabic pages are the same addresses with ?lang=ar. Also builds robots.txt and sitemap.xml.
 */
import { parsePath, pathFor, titleFor } from '../../src/app/routes.js';
import { translate } from '../../src/i18n.arabic.js';
import { DEFAULT_CATALOG, wordsOf } from '../../src/puzzles/themes.js';
import { appUrl } from './mail.js';

const DESCRIPTIONS = {
  home: 'Play chess bots that copy real players, learn from interactive chess courses, and guess the Elo in Elodle, the daily chess game.',
  store: 'Interactive chess courses on openings, tactics, strategy and endgames.',
  bots: 'Play a chess bot that learned one real player: their openings, habits, traps and mistakes.',
  start: 'Find the chess course that fits your level, and try a free lesson.',
  pricing: 'Free to start. Chess bot plans and courses, paid once. Nothing renews.',
  terms: 'The terms that apply when you use the site, buy a course or subscribe to the chess bots.',
  privacy: 'What personal data we collect, why, who receives it, and your rights.',
  refunds: 'When and how you can get a refund for a course or a chess bot subscription.',
  guess: 'Elodle is the daily Guess the Elo chess game: watch a real game with the names hidden and guess both players’ ratings.',
  evaluate: 'A calm position from a real master game. Judge who stands better, then find the quiet strategic move. A new one every day.',
  puzzleHome: 'Free chess puzzles with a rating: checkmates, forks, pins, sacrifices and endgames. Pick an idea or play them mixed, and get harder puzzles as you improve.',
  teach: 'For chess coaches: turn your PGN files and Lichess studies into interactive lessons, and send them to your students.',
  partners: 'The people and organizations that work with Chess Arena.',
  events: 'Chess tournaments, simuls, camps and online arenas. Find one near you and sign up in a minute.',
};
const PRIVATE_VIEWS = new Set(['join', 'eventNew', 'myEvents', 'eventEdit', 'eventManage', 'library', 'cart', 'account', 'review', 'editor', 'signin', 'signup', 'recover', 'reset']);
// Other names people search for; they help Google connect them to this site.
const ALT_NAMES = ['Chess Arenas', 'ChessArenas', 'تشيس أرينا'];
const IMAGES = { default: '/og/chess-arena.png', guess: '/og/elodle.png', bots: '/og/bots.png' };
// Main sections, linked from every page's readable version.
const SECTIONS = [
  ['bots', 'Chess bots', 'Play a bot that copies a real player’s openings and mistakes.'],
  ['store', 'Courses', 'Interactive chess courses: read the idea, then play the move.'],
  ['puzzleHome', 'Puzzles', 'Free rated chess puzzles: forks, pins, checkmates and more.'],
  ['guess', 'Elodle', 'The daily Guess the Elo game.'],
  ['events', 'Chess events', 'Tournaments and simuls near you or online.'],
  ['pricing', 'Pricing', 'Free to start, with Pro and Premium plans.'],
];

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

const clip = (text, max) => {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
};

const absolute = (value, origin) => (!value ? '' : /^https?:\/\//.test(value) ? value : `${origin}${value.startsWith('/') ? '' : '/'}${value}`);
const withLang = (url, lang) => (lang === 'ar' ? `${url}${url.includes('?') ? '&' : '?'}lang=ar` : url);

/** "Sat 20 Dec 2026, Amman, Jordan" for an event's preview text, in the event's own time zone. */
function eventLine(event, lang = 'en') {
  let when = '';
  try { when = new Date(event.starts_at).toLocaleDateString(lang === 'ar' ? 'ar-JO' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: event.time_zone || 'UTC' }); } catch { when = ''; }
  let country = event.country || '';
  try { if (country) country = new Intl.DisplayNames([lang], { type: 'region' }).of(country) || country; } catch { /* keep the code */ }
  const where = event.mode === 'online' ? translate('Online', lang) : [event.city, country].filter(Boolean).join(lang === 'ar' ? '، ' : ', ');
  return [when, where].filter(Boolean).join(' · ');
}

/** schema.org data for an approved event (Google can show it in event search results). */
function eventData(event, url, image, organization) {
  const online = event.mode === 'online';
  const hybrid = event.mode === 'hybrid';
  const place = {
    '@type': 'Place',
    name: event.venue || event.city || 'Venue',
    address: { '@type': 'PostalAddress', streetAddress: event.address || undefined, addressLocality: event.city || undefined, addressCountry: event.country || undefined },
  };
  const virtual = { '@type': 'VirtualLocation', url: event.online_url || url };
  const data = {
    '@type': 'Event',
    name: event.title,
    description: clip(event.summary || event.description, 300) || undefined,
    startDate: new Date(event.starts_at).toISOString(),
    endDate: event.ends_at ? new Date(event.ends_at).toISOString() : undefined,
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: `https://schema.org/${online ? 'Online' : hybrid ? 'Mixed' : 'Offline'}EventAttendanceMode`,
    location: online ? virtual : hybrid ? [place, virtual] : place,
    image: image ? [image] : undefined,
    url,
    organizer: event.organizer_name ? { '@type': 'Organization', name: event.organizer_name } : { '@id': organization },
  };
  if (event.price != null) {
    data.offers = { '@type': 'Offer', price: String(Number(event.price)), priceCurrency: (event.currency || 'JOD').trim(), url, availability: 'https://schema.org/InStock' };
  }
  return data;
}

/** Metadata for one address. `lookup` reads the database: { book(id), bot(token), event(slug), organizer(handle), brandName(), socials() }. */
export async function metaFor(pathname, search, lookup, origin = appUrl()) {
  const route = parsePath(pathname);
  const params = new URLSearchParams(search || '');
  const lang = params.get('lang') === 'ar' ? 'ar' : 'en';
  const tr = (text, values) => translate(text, lang, values);
  const brandName = (await lookup.brandName()) || 'Chess Arena';
  const path = pathname === '/index.html' ? '/' : pathname;
  const organization = `${origin}/#organization`;
  const meta = {
    lang,
    title: titleFor(route.view, { brandName, puzzle: route.view === 'puzzlePlay' ? route.activeId : '', t: tr }),
    description: tr(DESCRIPTIONS[route.view] || DESCRIPTIONS.home),
    image: absolute(IMAGES[route.view] || IMAGES.default, origin),
    path,
    url: `${origin}${path}`,
    type: 'website',
    noindex: PRIVATE_VIEWS.has(route.view) || route.view === 'notfound',
    missing: route.view === 'notfound', // answered with 404, so search engines drop the address
    heading: '',
    detail: '',
    data: [],
    crumbs: null,
  };
  meta.heading = meta.title.split(' · ')[0];
  // hidden until an admin turns it on: until then the address does not exist for visitors
  if (route.view === 'partners' && !(await lookup.partnersVisible?.())) {
    meta.title = titleFor('notfound', { brandName, t: tr });
    meta.description = tr(DESCRIPTIONS.home);
    meta.heading = meta.title.split(' · ')[0];
    meta.noindex = true;
    meta.missing = true;
  }
  if (route.view === 'home') {
    meta.title = tr('{brand}: chess bots, courses and Elodle', { brand: brandName });
    meta.heading = brandName;
  }
  if (route.view === 'puzzleHome') {
    meta.title = `${tr('Chess puzzles for every level, free')} · ${brandName}`;
    meta.heading = tr('Puzzles');
    const { themes } = await lookup.puzzleCatalog?.() || DEFAULT_CATALOG;
    meta.detail = themes.filter(theme => theme.open).map(theme => `${wordsOf(theme, 'name', lang, translate)}: ${wordsOf(theme, 'about', lang, translate)}`).join(' ');
  }
  if (route.view === 'puzzlePlay') {
    const theme = (await lookup.puzzleCatalog?.() || DEFAULT_CATALOG).theme(route.activeId);
    meta.noindex = !theme?.open;
    if (theme?.open) {
      const name = wordsOf(theme, 'name', lang, translate), about = wordsOf(theme, 'about', lang, translate);
      meta.title = `${tr('Chess puzzles: {name}', { name })} · ${brandName}`;
      meta.heading = name;
      meta.description = tr('Free chess puzzles: {name}. {about} They get harder as your rating climbs.', { name, about });
      meta.crumbs = [[tr('Puzzles'), '/puzzles'], [name, path]];
    }
  }
  if (route.view === 'guess') {
    meta.title = `${tr('Elodle: the daily Guess the Elo chess game')} · ${brandName}`;
    meta.heading = tr('Elodle');
    meta.detail = tr('Every day everyone gets the same real chess game, with the players’ names and ratings hidden. Step through the moves, guess the Elo of White and Black, then see how close you were. The level changes every day, from beginners to grandmasters.');
    meta.data.push({
      '@type': 'WebApplication',
      name: 'Elodle',
      alternateName: ['Guess the Elo', 'Elodle chess', 'إيلودل'],
      url: `${origin}/elodle`,
      description: meta.description,
      applicationCategory: 'GameApplication',
      operatingSystem: 'Any',
      isAccessibleForFree: true,
      inLanguage: ['en', 'ar'],
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      publisher: { '@id': organization },
    });
  }
  if (['product', 'learn', 'puzzles'].includes(route.view) && route.activeId) {
    const book = await lookup.book(route.activeId);
    if (book) {
      meta.title = `${book.title}${book.author ? ` — ${book.author}` : ''} · ${brandName}`;
      meta.heading = book.title;
      meta.description = clip(book.description, 200) || meta.description;
      meta.detail = clip(book.description, 600);
      meta.image = absolute(book.cover_image && book.cover_media_type !== 'video' ? book.cover_image : '', origin) || meta.image;
      meta.path = `/courses/${encodeURIComponent(book.id)}`;
      meta.url = `${origin}${meta.path}`;
      meta.type = 'book';
      meta.noindex = route.view !== 'product';
      meta.crumbs = [[tr('Courses'), '/courses'], [book.title, meta.path]];
      meta.data.push({
        '@type': 'Course',
        name: book.title,
        description: clip(book.description, 300) || meta.description,
        url: meta.url,
        image: meta.image || undefined,
        author: book.author ? { '@type': 'Person', name: book.author } : undefined,
        provider: { '@id': organization },
      });
    } else meta.noindex = true;
  }
  if (route.view === 'event' && route.activeId) {
    const event = await lookup.event?.(route.activeId);
    if (event) {
      meta.title = `${event.title} · ${brandName}`;
      meta.heading = event.title;
      meta.description = clip([eventLine(event, lang), event.summary].filter(Boolean).join('. '), 200) || tr(DESCRIPTIONS.events);
      meta.detail = clip(event.description || event.summary, 600);
      meta.image = absolute(event.cover_image, origin) || meta.image;
      meta.path = `/events/${encodeURIComponent(event.slug)}`;
      meta.url = `${origin}${meta.path}`;
      meta.type = 'article';
      meta.crumbs = [[tr('Chess events'), '/events'], [event.title, meta.path]];
      if (event.starts_at) meta.data.push(eventData(event, meta.url, absolute(event.cover_image, origin), organization));
    } else meta.noindex = true;
  }
  if (route.view === 'organizer' && route.activeId) {
    const organizer = await lookup.organizer?.(route.activeId);
    if (organizer) {
      meta.title = `${organizer.name} · ${brandName}`;
      meta.heading = organizer.name;
      meta.description = clip(organizer.bio, 200) || `Chess events organized by ${organizer.name}.`;
      meta.image = absolute(organizer.logo, origin) || meta.image;
      meta.path = `/organizers/${encodeURIComponent(organizer.handle)}`;
      meta.url = `${origin}${meta.path}`;
      meta.type = 'profile';
    } else meta.noindex = true;
  }
  if (route.view === 'instructor' && route.activeId) {
    const person = await lookup.instructor?.(route.activeId);
    if (person) {
      meta.title = `${person.name} · ${brandName}`;
      meta.heading = person.name;
      meta.description = clip(person.bio, 200) || (lang === 'ar' ? `كتب الشطرنج التفاعلية من ${person.name}.` : `Interactive chess books by ${person.name}.`);
      meta.image = absolute(person.photo, origin) || meta.image;
      meta.path = `/instructors/${encodeURIComponent(person.handle)}`;
      meta.url = `${origin}${meta.path}`;
      meta.type = 'profile';
    } else meta.noindex = true;
  }
  const token = params.get('bot');
  if (route.view === 'bots' && token) {
    const bot = await lookup.bot(token);
    if (bot) {
      meta.title = `Play ${bot.name} · ${brandName}`;
      meta.description = `A chess bot that plays like ${bot.username}, built from their real games.`;
      meta.noindex = true;
    }
  }
  // Arabic pages are their own addresses, so their canonical link keeps ?lang=ar
  meta.url = withLang(meta.url, lang);
  const socials = ((await lookup.socials?.()) || []).filter(Boolean);
  meta.data.unshift(
    { '@type': 'Organization', '@id': organization, name: brandName, alternateName: ALT_NAMES, url: `${origin}/`, logo: `${origin}/icons/icon-512.png`, sameAs: socials.length ? socials : undefined },
    { '@type': 'WebSite', '@id': `${origin}/#website`, name: brandName, alternateName: ALT_NAMES, url: `${origin}/`, inLanguage: ['en', 'ar'], publisher: { '@id': organization } },
  );
  if (meta.crumbs) {
    meta.data.push({
      '@type': 'BreadcrumbList',
      itemListElement: [[brandName, '/'], ...meta.crumbs].map(([name, href], i) => ({ '@type': 'ListItem', position: i + 1, name, item: withLang(`${origin}${href}`, lang) })),
    });
  }
  return meta;
}

/** JSON for a <script> tag: "<" escaped so text in it can never close the tag. */
const jsonForScript = value => JSON.stringify(value).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, c => `\\u${c.charCodeAt(0).toString(16)}`);

/** The page as plain HTML for the first load: a heading, what it is, and links to the main sections. */
export function pageShell(meta) {
  const lang = meta.lang || 'en';
  const tr = text => translate(text, lang);
  const href = view => escapeHtml(withLang(pathFor({ view }), lang));
  const links = SECTIONS.map(([view, label, about]) => `<li><a href="${href(view)}">${escapeHtml(tr(label))}</a> <span>${escapeHtml(tr(about))}</span></li>`).join('');
  return [
    '<div class="ssr">',
    `<p class="ssr-brand"><a href="${escapeHtml(withLang('/', lang))}">Chess Arena</a></p>`,
    `<h1>${escapeHtml(meta.heading || meta.title)}</h1>`,
    `<p>${escapeHtml(meta.description)}</p>`,
    meta.detail && meta.detail !== meta.description ? `<p>${escapeHtml(meta.detail)}</p>` : '',
    `<ul>${links}</ul>`,
    '</div>',
  ].join('');
}

/** Writes the metadata into the page: head tags, structured data, language, and the readable version. */
export function injectMeta(html, meta) {
  const lang = meta.lang || 'en';
  const base = meta.url.replace(/[?&]lang=ar$/, '');
  const alternates = meta.noindex ? [] : [
    `<link rel="alternate" hreflang="en" href="${escapeHtml(base)}" />`,
    `<link rel="alternate" hreflang="ar" href="${escapeHtml(withLang(base, 'ar'))}" />`,
    `<link rel="alternate" hreflang="x-default" href="${escapeHtml(base)}" />`,
  ];
  const tags = [
    `<title>${escapeHtml(meta.title)}</title>`,
    `<meta name="description" content="${escapeHtml(meta.description)}" />`,
    `<link rel="canonical" href="${escapeHtml(meta.url)}" />`,
    ...alternates,
    `<meta property="og:site_name" content="Chess Arena" />`,
    `<meta property="og:title" content="${escapeHtml(meta.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
    `<meta property="og:type" content="${escapeHtml(meta.type)}" />`,
    `<meta property="og:url" content="${escapeHtml(meta.url)}" />`,
    `<meta property="og:locale" content="${lang === 'ar' ? 'ar_JO' : 'en_US'}" />`,
    `<meta property="og:locale:alternate" content="${lang === 'ar' ? 'en_US' : 'ar_JO'}" />`,
    meta.image && `<meta property="og:image" content="${escapeHtml(meta.image)}" />`,
    `<meta name="twitter:card" content="${meta.image ? 'summary_large_image' : 'summary'}" />`,
    meta.image && `<meta name="twitter:image" content="${escapeHtml(meta.image)}" />`,
    meta.noindex && '<meta name="robots" content="noindex" />',
    meta.data?.length && `<script type="application/ld+json">${jsonForScript({ '@context': 'https://schema.org', '@graph': meta.data })}</script>`,
  ].filter(Boolean).join('\n    ');
  let out = html
    .replace(/<title>[\s\S]*?<\/title>\s*/i, '')
    .replace(/<meta name="description"[^>]*>\s*/i, '')
    .replace(/<\/head>/i, `    ${tags}\n  </head>`);
  if (lang === 'ar') out = out.replace(/<html lang="en"/i, '<html lang="ar" dir="rtl"');
  if (meta.heading !== undefined) out = out.replace(/<div id="root"><\/div>/i, `<div id="root">${pageShell(meta)}</div>`);
  return out;
}

export function robotsTxt(origin = appUrl()) {
  return ['User-agent: *', 'Disallow: /studio', 'Disallow: /account', 'Disallow: /library', 'Disallow: /cart', 'Disallow: /review', 'Disallow: /join/', 'Disallow: /learn/', 'Disallow: /puzzles/', 'Allow: /puzzles/play/', 'Disallow: /api/', '', `Sitemap: ${origin}/sitemap.xml`, ''].join('\n');
}

/**
 * `books`: [{ id, updated_at }] of published courses; `events`: [{ slug, updated_at }] of approved upcoming events.
 * `extra`: more addresses to list, for pages an admin can switch on.
 * Each page is listed in English and Arabic, each naming the other as its alternate.
 */
export function sitemapXml(books, origin = appUrl(), events = [], catalog = DEFAULT_CATALOG, extra = []) {
  const entry = (loc, lastmod) => {
    const alt = `<xhtml:link rel="alternate" hreflang="en" href="${escapeHtml(loc)}"/><xhtml:link rel="alternate" hreflang="ar" href="${escapeHtml(withLang(loc, 'ar'))}"/>`;
    const mod = lastmod ? `<lastmod>${new Date(lastmod).toISOString().slice(0, 10)}</lastmod>` : '';
    return [loc, withLang(loc, 'ar')].map(url => `  <url><loc>${escapeHtml(url)}</loc>${mod}${alt}</url>`).join('\n');
  };
  const pages = ['/', '/courses', '/bots', '/puzzles', ...catalog.themes.filter(theme => theme.open).map(theme => `/puzzles/play/${theme.key}`), '/elodle', '/evaluate', '/events', '/teach', '/pricing', '/get-started', '/terms', '/privacy', '/refunds', ...extra];
  const urls = [
    ...pages.map(p => entry(`${origin}${p}`)),
    ...books.map(book => entry(`${origin}/courses/${encodeURIComponent(book.id)}`, book.updated_at)),
    ...events.map(event => entry(`${origin}/events/${encodeURIComponent(event.slug)}`, event.updated_at)),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join('\n')}\n</urlset>\n`;
}
