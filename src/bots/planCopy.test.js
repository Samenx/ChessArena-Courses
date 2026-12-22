import test from 'node:test';
import assert from 'node:assert/strict';
import { cardText, normalizeCopy, numberLines } from './planCopy.js';

const t = (s, p) => (p ? s.replace('{n}', p.n) : s);

test('untouched cards use the default wording', () => {
  const words = cardText({}, 'pro', 'ar', s => `AR:${s}`);
  assert.equal(words.custom, false);
  assert.equal(words.intro, 'AR:Everything in Free, plus:');
});

test('custom text per language, an empty Arabic line falls back to English', () => {
  const copy = normalizeCopy({ pro: { intro: { en: 'Hi', ar: '' }, items: [{ en: 'A', ar: 'أ' }, { en: 'B', ar: '' }, { en: '', ar: '' }] } });
  assert.deepEqual(cardText(copy, 'pro', 'ar', t), { intro: 'Hi', items: ['أ', 'B'], custom: true });
  assert.equal(copy.pro.items.length, 2, 'empty lines are dropped');
});

test('copy is bounded', () => {
  assert.throws(() => normalizeCopy({ free: { items: Array.from({ length: 9 }, () => ({ en: 'x' })) } }), /at most 8/);
  assert.equal(normalizeCopy({ free: { intro: { en: 'x'.repeat(500) }, items: [] } }).free.intro.en.length, 200);
  assert.deepEqual(normalizeCopy('nonsense'), {});
});

test('lines with numbers follow the limits', () => {
  const lines = numberLines({ fastGames: 30, deepGames: 150, masterGames: 1500, proBots: 4, maxBots: 9 });
  assert.deepEqual(lines.pro.map(([s, p]) => t(s, p)), ['Up to 4 bots', 'In-depth bots: built from 150 games', 'Unlimited Elodle games', 'Unlimited strategy positions, with a positional rating']);
  assert.equal(t(...lines.premium[0]), 'Up to 9 bots');
  assert.equal(t(...lines.premium[1]), 'Master bots: up to 1,500 games analysed');
});
