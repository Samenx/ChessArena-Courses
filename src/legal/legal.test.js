import test from 'node:test';
import assert from 'node:assert/strict';
import { LEGAL_VIEWS, legalDocument } from './legal.js';

test('every legal page exists in English and Arabic with the same sections', () => {
  for (const view of LEGAL_VIEWS) {
    const en = legalDocument(view, { language: 'en', brand: 'Chess Arena', contact: 'help@example.com' });
    const ar = legalDocument(view, { language: 'ar', brand: 'Chess Arena', contact: 'help@example.com' });
    assert.ok(en.title && ar.title);
    assert.equal(en.sections.length, ar.sections.length, `${view}: Arabic and English have the same sections`);
    en.sections.forEach((section, i) => assert.equal(section.paragraphs.length, ar.sections[i].paragraphs.length, `${view}: ${section.heading}`));
  }
});

test('placeholders are filled in', () => {
  for (const view of LEGAL_VIEWS) for (const language of ['en', 'ar']) {
    const text = JSON.stringify(legalDocument(view, { language, brand: 'Board Lab', contact: 'help@example.com' }));
    assert.doesNotMatch(text, /\{(brand|contact)\}/);
  }
  assert.match(JSON.stringify(legalDocument('privacy', { brand: 'Board Lab', contact: 'help@example.com' })), /help@example\.com/);
  assert.match(legalDocument('terms', { contact: '' }).sections.at(-1).paragraphs.at(-1), /Help page/, 'falls back when no email is set');
});

test('unknown pages give nothing', () => {
  assert.equal(legalDocument('cookies'), null);
});
