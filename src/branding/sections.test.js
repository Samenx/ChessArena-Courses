import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_HOME, defaultSections, homeSections, newSection, normalizeHome, normalizeSections } from './home.js';

test('older home settings render as the default section layout', () => {
  const sections = homeSections({ ...DEFAULT_HOME });
  assert.deepEqual(sections.map(s => s.type), ['continue', 'hero', 'courses', 'features']);
  assert.equal(sections[1].content.title, DEFAULT_HOME.title);
});

test('normalizes sections, styles and links', () => {
  const [hero, slider] = normalizeSections([
    { ...newSection('hero'), style: { background: '#ABCDEF', paddingY: 999, align: 'center' } },
    { id: 'slides', type: 'slider', content: { slides: [{ image: '/media/a.jpg', title: 'One', button: { label: 'Open', target: 'book:book-1' } }] } },
  ]);
  assert.equal(hero.style.background, '#abcdef');
  assert.equal(hero.style.paddingY, 200);
  assert.equal(slider.content.slides[0].button.target, 'book:book-1');
  assert.throws(() => normalizeSections([{ type: 'hero', content: { primary: { label: 'x', target: 'nowhere' } } }]), /known page/);
  assert.throws(() => normalizeSections([{ type: 'image', content: { url: 'http://insecure' } }]), /HTTPS/);
  assert.throws(() => normalizeSections([{ type: 'unknown' }]), /invalid/);
  assert.equal(normalizeHome({ ...DEFAULT_HOME, sections: defaultSections() }).sections.length, 4);
});
