import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_HOME, defaultSections, homeSections, newSection, normalizeHome, normalizeSections } from './home.js';

test('older home settings render as the default section layout', () => {
  const sections = homeSections({ ...DEFAULT_HOME });
  assert.deepEqual(sections.map(s => s.type), ['continue', 'hero', 'courses', 'events', 'features']);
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
  assert.equal(normalizeHome({ ...DEFAULT_HOME, sections: defaultSections() }).sections.length, 5);
});

test('the upcoming events section keeps its settings in range', () => {
  const [events] = normalizeSections([{ id: 'ev', type: 'events', content: { title: 'Next up', mode: 'online', limit: 99 } }]);
  assert.deepEqual(events.content, { title: 'Next up', subtitle: '', mode: 'online', limit: 12, showAllLink: true });
  assert.equal(normalizeSections([{ type: 'events', content: { mode: 'moon' } }])[0].content.mode, 'all');
  assert.equal(normalizeSections([{ type: 'cta', content: { title: 'x', button: { label: 'Go', target: 'events' } } }])[0].content.button.target, 'events');
});

test('the feature slider is on for a new home page and stays off where nobody asked for it', () => {
  assert.equal(defaultSections()[1].content.slider, true);
  const [own, on] = normalizeSections([newSection('hero'), { type: 'hero', content: { title: 'x', showPuzzle: false, slider: true } }]);
  assert.equal(own.content.slider, false);
  assert.equal(on.content.slider, true);
});
