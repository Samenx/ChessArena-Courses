import test from 'node:test';
import assert from 'node:assert/strict';
import { appearanceVars, DEFAULT_FOOTER, normalizeAppearance, normalizeFooter, telHref } from './site.js';

test('the default footer carries the Chess Arena socials and phone', () => {
  const footer = normalizeFooter(undefined);
  assert.equal(footer.socials.facebook, 'https://www.facebook.com/profile.php?id=61596560513247');
  assert.equal(footer.socials.instagram, 'https://www.instagram.com/chessarenajo/');
  assert.equal(footer.phone, '0770601798');
  assert.deepEqual(footer.columns, DEFAULT_FOOTER.columns);
});

test('footer links are checked: https, right network, known pages only', () => {
  assert.throws(() => normalizeFooter({ socials: { facebook: 'http://facebook.com/x' } }), /https/);
  assert.throws(() => normalizeFooter({ socials: { instagram: 'https://evil.example/chessarenajo' } }), /point to Instagram/);
  assert.throws(() => normalizeFooter({ phone: 'call me' }), /phone number/);
  const footer = normalizeFooter({ columns: [{ title: 'X', links: ['store', 'nope', 'help'] }] });
  assert.deepEqual(footer.columns[0].links, ['store', 'help']);
});

test('local Jordanian numbers dial with +962', () => {
  assert.equal(telHref('0770601798'), 'tel:+962770601798');
  assert.equal(telHref('+962 77 060 1798'), 'tel:+962770601798');
  assert.equal(telHref('00962770601798'), 'tel:+962770601798');
});

test('appearance becomes CSS variables for the active theme only', () => {
  const a = normalizeAppearance({ page: { background: '#FAFAF0', darkBackground: '#101010', backgroundImage: '/media/a.jpg', veil: 40 }, footer: { color: '#ffffff' } });
  assert.equal(appearanceVars(a, false)['--app-bg'], '#fafaf0');
  assert.equal(appearanceVars(a, true)['--app-bg'], '#101010');
  assert.equal(appearanceVars(a)['--app-image'], 'url("/media/a.jpg")');
  assert.equal(appearanceVars(a)['--foot-ink'], '#ffffff');
  assert.equal(appearanceVars(normalizeAppearance({}))['--app-bg'], undefined);
  assert.throws(() => normalizeAppearance({ page: { backgroundImage: 'javascript:alert(1)' } }), /HTTPS/);
});
