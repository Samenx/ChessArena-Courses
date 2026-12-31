import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_PARTNERS, normalizePartners, posterFor } from './core.js';

test('neighbours never share a poster, however long the list', () => {
  for (let i = 1; i < MAX_PARTNERS; i++) for (const back of [1, 2]) {
    if (i < back) continue;
    assert.notEqual(posterFor(i).piece, posterFor(i - back).piece);
    assert.notEqual(posterFor(i).color, posterFor(i - back).color);
  }
});

test('partners are cleaned, and problems name the partner', () => {
  const [first, second] = normalizePartners([
    { id: 'a', name: ' Royal Club ', link: 'royal.example', image: '/media/x.png', info: ' Hi ', extra: 1 },
    { id: 'a', name: 'Two' },
  ]);
  assert.deepEqual(first, { id: 'a', name: 'Royal Club', image: '/media/x.png', link: 'https://royal.example/', info: 'Hi', infoAr: '' });
  assert.notEqual(second.id, 'a');
  assert.throws(() => normalizePartners([{ name: 'A' }, { name: ' ' }]), error => error.index === 1);
  for (const link of ['javascript:alert(1)', 'data:text/html,x', 'nonsense']) assert.throws(() => normalizePartners([{ name: 'A', link }]), /website address/);
  for (const image of ['https://other.example/x.png', '/media/../x', '/media/x"y.png']) assert.throws(() => normalizePartners([{ name: 'A', image }]), /uploaded/);
  assert.throws(() => normalizePartners(Array.from({ length: MAX_PARTNERS + 1 }, () => ({ name: 'A' }))), /at most 63/);
  assert.throws(() => normalizePartners({}), /not valid/);
});
