import test from 'node:test';
import assert from 'node:assert/strict';
import { injectMeta, metaFor, robotsTxt, sitemapXml } from './seo.js';

const lookup = {
  brandName: async () => 'Arena',
  book: async id => (id === 'vienna' ? { id: 'vienna', title: 'The Vienna <Gambit>', author: 'IM X', description: 'Attack   with f4.', cover_image: '/media/c.jpg', cover_media_type: 'image' } : null),
  bot: async token => (token === 'tok' ? { name: 'Magnus bot', username: 'magnus' } : null),
};
const origin = 'https://arena.test';

test('course pages get their own title, description, image and canonical link', async () => {
  const meta = await metaFor('/courses/vienna', '', lookup, origin);
  assert.equal(meta.title, 'The Vienna <Gambit> — IM X · Arena');
  assert.equal(meta.description, 'Attack with f4.');
  assert.equal(meta.image, 'https://arena.test/media/c.jpg');
  assert.equal(meta.url, 'https://arena.test/courses/vienna');
  assert.equal(meta.noindex, false);
  const lesson = await metaFor('/learn/vienna/2', '', lookup, origin);
  assert.equal(lesson.url, 'https://arena.test/courses/vienna');
  assert.equal(lesson.noindex, true);
});

test('private and unknown pages are not indexed', async () => {
  assert.equal((await metaFor('/library', '', lookup, origin)).noindex, true);
  assert.equal((await metaFor('/courses/missing', '', lookup, origin)).noindex, true);
  assert.equal((await metaFor('/nope', '', lookup, origin)).noindex, true);
  assert.equal((await metaFor('/courses', '', lookup, origin)).noindex, false);
});

test('shared bot links preview the bot', async () => {
  const meta = await metaFor('/bots', '?bot=tok', lookup, origin);
  assert.match(meta.title, /Magnus bot/);
});

test('injectMeta replaces the default title and escapes values', async () => {
  const html = '<html><head><title>Old</title>\n<meta name="description" content="old" />\n</head><body></body></html>';
  const out = injectMeta(html, await metaFor('/courses/vienna', '', lookup, origin));
  assert.equal((out.match(/<title>/g) || []).length, 1);
  assert.match(out, /<title>The Vienna &lt;Gambit&gt; — IM X · Arena<\/title>/);
  assert.match(out, /og:image" content="https:\/\/arena.test\/media\/c.jpg"/);
  assert.doesNotMatch(out, /content="old"/);
});

test('robots and sitemap', () => {
  assert.match(robotsTxt(origin), /Sitemap: https:\/\/arena.test\/sitemap.xml/);
  const xml = sitemapXml([{ id: 'vienna', updated_at: '2026-01-02T00:00:00Z' }], origin);
  assert.match(xml, /<loc>https:\/\/arena.test\/courses\/vienna<\/loc><lastmod>2026-01-02<\/lastmod>/);
  assert.match(xml, /<loc>https:\/\/arena.test\/pricing<\/loc>/);
});

test('event and organizer pages get their own preview; organizer tools stay out of search', async () => {
  const events = {
    ...lookup,
    event: async slug => (slug === 'amman-rapid' ? { slug, title: 'Amman Rapid Open', summary: 'Seven rounds of rapid.', cover_image: '/media/poster.jpg', starts_at: '2026-12-20T06:00:00Z', time_zone: 'Asia/Amman', mode: 'in_person', city: 'Amman', country: 'JO' } : null),
    organizer: async handle => (handle === 'amman-club' ? { handle, name: 'Amman Chess Club', bio: '', logo: '' } : null),
  };
  const meta = await metaFor('/events/amman-rapid', '', events, origin);
  assert.equal(meta.title, 'Amman Rapid Open · Arena');
  assert.match(meta.description, /^Sun, 20 Dec 2026 · Amman, Jordan\. Seven rounds of rapid\.$/);
  assert.equal(meta.image, 'https://arena.test/media/poster.jpg');
  assert.equal(meta.noindex, false);
  assert.equal((await metaFor('/events/hidden', '', events, origin)).noindex, true);
  const club = await metaFor('/organizers/amman-club', '', events, origin);
  assert.equal(club.description, 'Chess events organized by Amman Chess Club.');
  for (const path of ['/events/new', '/events/mine', '/events/amman-rapid/edit', '/events/amman-rapid/manage']) {
    assert.equal((await metaFor(path, '', events, origin)).noindex, true, path);
  }
  const xml = sitemapXml([], origin, [{ slug: 'amman-rapid', updated_at: '2026-12-01T00:00:00Z' }]);
  assert.match(xml, /<loc>https:\/\/arena.test\/events<\/loc>/);
  assert.match(xml, /<loc>https:\/\/arena.test\/events\/amman-rapid<\/loc><lastmod>2026-12-01<\/lastmod>/);
});

test('Elodle has its own page: title, image, structured data and readable text', async () => {
  const meta = await metaFor('/elodle', '', lookup, origin);
  assert.equal(meta.title, 'Elodle: the daily Guess the Elo chess game · Arena');
  assert.equal(meta.image, 'https://arena.test/og/elodle.png');
  const html = injectMeta('<html lang="en"><head><title>x</title></head><body><div id="root"></div></body></html>', meta);
  const data = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(html)[1]);
  const types = data['@graph'].map(d => d['@type']);
  assert.deepEqual(types, ['Organization', 'WebSite', 'WebApplication']);
  assert.equal(data['@graph'][1].name, 'Arena');
  assert.ok(data['@graph'][1].alternateName.includes('Chess Arenas'));
  assert.match(html, /<div id="root"><div class="ssr">.*<h1>Elodle<\/h1>/s);
  assert.match(html, /<a href="\/bots">Chess bots<\/a>/);
  assert.match(html, /hreflang="ar" href="https:\/\/arena.test\/elodle\?lang=ar"/);
});

test('Arabic pages: ?lang=ar gives Arabic text, right-to-left, and their own canonical link', async () => {
  const meta = await metaFor('/elodle', '?lang=ar', lookup, origin);
  assert.equal(meta.lang, 'ar');
  assert.match(meta.title, /^إيلودل/);
  assert.equal(meta.url, 'https://arena.test/elodle?lang=ar');
  const html = injectMeta('<html lang="en"><head></head><body><div id="root"></div></body></html>', meta);
  assert.match(html, /<html lang="ar" dir="rtl"/);
  assert.match(html, /<a href="\/bots\?lang=ar">/);
  assert.match(html, /hreflang="en" href="https:\/\/arena.test\/elodle"/);
});

test('structured data cannot break out of its script tag, and events become schema.org events', async () => {
  const events = { ...lookup, event: async slug => ({ slug, title: 'Open </script><script>alert(1)</script>', summary: 'Rapid', starts_at: '2026-12-20T06:00:00Z', ends_at: '2026-12-20T14:00:00Z', mode: 'in_person', city: 'Amman', country: 'JO', venue: 'Club', price: '5.00', currency: 'JOD' }) };
  const meta = await metaFor('/events/x', '', events, origin);
  const html = injectMeta('<html><head></head><body><div id="root"></div></body></html>', meta);
  assert.equal((html.match(/<\/script>/g) || []).length, 1);
  const data = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(html)[1])['@graph'];
  const event = data.find(d => d['@type'] === 'Event');
  assert.equal(event.eventAttendanceMode, 'https://schema.org/OfflineEventAttendanceMode');
  assert.equal(event.location.address.addressLocality, 'Amman');
  assert.deepEqual([event.offers.price, event.offers.priceCurrency], ['5', 'JOD']);
  assert.equal(data.at(-1)['@type'], 'BreadcrumbList');
});

test('the sitemap lists English and Arabic addresses with each other as alternates', () => {
  const xml = sitemapXml([], origin);
  assert.match(xml, /<loc>https:\/\/arena.test\/elodle<\/loc><xhtml:link rel="alternate" hreflang="en"/);
  assert.match(xml, /<loc>https:\/\/arena.test\/elodle\?lang=ar<\/loc>/);
  assert.doesNotMatch(xml, /guess-the-elo/);
});

test('the partners page does not exist for visitors until it is shown', async () => {
  const hidden = await metaFor('/partners', '', { ...lookup, partnersVisible: async () => false }, origin);
  assert.deepEqual([hidden.missing, hidden.noindex], [true, true]);
  assert.doesNotMatch(JSON.stringify([hidden.title, hidden.heading, hidden.description]), /partner/i);
  const shown = await metaFor('/partners', '', { ...lookup, partnersVisible: async () => true }, origin);
  assert.deepEqual([shown.missing, shown.noindex, shown.title], [false, false, 'Our partners · Arena']);
  assert.doesNotMatch(sitemapXml([], origin), /partners/);
  assert.match(sitemapXml([], origin, [], undefined, ['/partners']), /arena\.test\/partners</);
});
