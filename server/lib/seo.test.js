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
