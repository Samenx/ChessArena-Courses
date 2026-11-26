import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultCoverDesign, normalizeCoverDesign, resolveCoverText } from './cover.js';

test('the default design mirrors the typeset cover and validates', () => {
  const design = defaultCoverDesign({ category: 'Endgames' });
  assert.equal(design.background, '#57442f');
  assert.deepEqual(design.layers.map(l => l.id), ['kicker', 'title', 'glyph', 'author']);
  assert.deepEqual(normalizeCoverDesign(design), design);
  assert.equal(normalizeCoverDesign(null), null);
});

test('placeholders follow the book details', () => {
  assert.equal(resolveCoverText('{title} — {author}', { title: 'Plans', author: 'Polgár' }), 'Plans — Polgár');
});

test('rejects unsafe or malformed designs', () => {
  const design = defaultCoverDesign({});
  assert.throws(() => normalizeCoverDesign({ ...design, background: 'red' }), /hex/);
  assert.throws(() => normalizeCoverDesign({ ...design, layers: [{ id: 'i', type: 'image', x: 0, y: 0, w: 20, url: 'javascript:alert(1)' }] }), /HTTPS/);
  assert.throws(() => normalizeCoverDesign({ ...design, layers: [design.layers[0], design.layers[0]] }), /unique/);
  assert.throws(() => normalizeCoverDesign({ ...design, layers: Array.from({ length: 31 }, (_, i) => ({ ...design.layers[0], id: `l${i}` })) }), /at most 30/);
  assert.throws(() => normalizeCoverDesign({ ...design, layers: [{ ...design.layers[1], size: 99 }] }), /text size/);
});
