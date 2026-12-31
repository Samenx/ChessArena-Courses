import test from 'node:test';
import assert from 'node:assert/strict';
import { directionFor, translate } from './i18n.arabic.js';

test('English is the default and unknown authored copy stays intact', () => {
  assert.equal(translate('Courses'), 'Courses');
  assert.equal(translate('An instructor supplied title'), 'An instructor supplied title');
});

test('Arabic translates core navigation and declares RTL direction', () => {
  assert.equal(translate('Courses', 'ar'), '\u0627\u0644\u062f\u0648\u0631\u0627\u062a');
  assert.equal(translate('White to move', 'ar'), '\u0627\u0644\u0623\u0628\u064a\u0636 \u064a\u0644\u0639\u0628');
  assert.equal(translate('Restart exercise', 'ar'), '\u0623\u0639\u062f \u0627\u0644\u062a\u0645\u0631\u064a\u0646');
  assert.equal(translate('Courses', 'ar'), 'الدورات');
  assert.equal(translate('Mark lesson complete', 'ar'), 'أكمل الدرس');
  assert.equal(translate('Course language', 'ar'), 'لغة الدورة');
  assert.equal(translate('Course contents', 'ar'), 'محتويات الدورة');
  assert.equal(translate('Paid checkout is currently unavailable.', 'ar'), 'الدفع للدورات المدفوعة غير متاح حاليًا.');
  assert.equal(translate('Next page', 'ar'), 'الصفحة التالية');
  assert.equal(translate('English', 'ar'), 'الإنجليزية');
  assert.equal(directionFor('ar'), 'rtl');
  assert.equal(directionFor('en'), 'ltr');
});

test('every phrase the learner screens pass to t() has an Arabic translation', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const root = path.dirname(new URL(import.meta.url).pathname);
  // Learner-facing code. The admin Studio is English-only.
  const dirs = ['app', 'store', 'reader', 'practice', 'ui', 'bots', 'events', 'guessElo', 'puzzleRoad', 'puzzles', 'evaluate', 'partners'];
  const files = dirs.flatMap(dir => fs.readdirSync(path.join(root, dir)).filter(name => /\.jsx?$/.test(name) && !/test/.test(name)).map(name => path.join(root, dir, name)));
  const missing = [];
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    for (const match of source.matchAll(/\bt\('((?:[^'\\]|\\.)+)'/g)) {
      const phrase = match[1].replace(/\\'/g, "'");
      if (translate(phrase, 'ar') === phrase) missing.push(`${path.basename(file)}: ${phrase}`);
    }
    for (const match of source.matchAll(/\btn\([^,]+,\s*'((?:[^'\\]|\\.)+)',\s*'((?:[^'\\]|\\.)+)'/g)) {
      for (const phrase of [match[1], match[2]]) if (translate(phrase, 'ar') === phrase) missing.push(`${path.basename(file)}: ${phrase}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('puzzle categories and ranks are translated', async () => {
  const { DEFAULT_CATALOG } = await import('./puzzles/themes.js');
  const { RANKS } = await import('./puzzles/ranks.js');
  const texts = [...RANKS.map(rank => rank.name), ...DEFAULT_CATALOG.categories.map(category => category.name), ...DEFAULT_CATALOG.themes.flatMap(theme => [theme.name, theme.about])];
  assert.deepEqual(texts.filter(text => translate(text, 'ar') === text), []);
});

test('Arabic nouns follow their number', () => {
  const lessons = n => translate('{n} lessons', 'ar', { n });
  assert.deepEqual([2, 3, 10, 11, 40, 99, 100, 103, 111].map(lessons), ['درسان', '3 دروس', '10 دروس', '11 درسًا', '40 درسًا', '99 درسًا', '100 درس', '103 دروس', '111 درسًا']);
  assert.equal(translate('{n}-day streak', 'ar', { n: 1 }), 'سلسلة يوم واحد');
  assert.equal(translate('{n}-day streak', 'ar', { n: 2 }), 'سلسلة يومين');
  assert.equal(translate('{n}-day streak', 'ar', { n: 12 }), 'سلسلة 12 يومًا');
  assert.equal(translate('{n} free sample lessons', 'ar', { n: 12 }), '12 درسًا تجريبيًا مجانيًا');
  assert.equal(translate('You solved {n} of {total} puzzles on the first try.', 'ar', { n: 4, total: 5 }), 'حللت 4 من 5 ألغاز من المحاولة الأولى.');
  assert.equal(translate('about {n} h', 'ar', { n: 1.5 }), 'نحو 1.5 ساعة', 'fractions stay as written');
});

test('placeholders are filled and server messages with names are translated', () => {
  assert.equal(translate('Step {n} of {total}', 'ar', { n: 2, total: 9 }), 'الخطوة 2 من 9');
  assert.equal(translate('Step {n} of {total}', 'en', { n: 2, total: 9 }), 'Step 2 of 9');
  assert.match(translate('This promo code only works for “Tactics”. It cannot be used on the courses in your cart.', 'ar'), /«Tactics»/);
});
