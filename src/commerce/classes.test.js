import test from 'node:test';
import assert from 'node:assert/strict';
import { homeworkState, joinMessage, normalizeClassCode, normalizeClassName, normalizeDue, reminderMessage } from './classes.js';

test('codes: any case, spaces and dashes, never a letter that is not used', () => {
  assert.equal(normalizeClassCode(' abcd-2345 '), 'ABCD2345');
  for (const bad of ['', 'ABCD', 'ABCDO234', 'ABCD12345', null, '../../x']) assert.equal(normalizeClassCode(bad), '');
});

test('names and days', () => {
  assert.equal(normalizeClassName('  Sunday   group '), 'Sunday group');
  assert.throws(() => normalizeClassName(' '));
  assert.throws(() => normalizeClassName('x'.repeat(81)));
  const now = Date.parse('2027-01-10T12:00:00Z');
  assert.equal(normalizeDue('2027-01-10', now), '2027-01-10');
  for (const bad of ['2027-02-30', '2026-12-01', '2029-01-01', 'tomorrow', undefined]) assert.throws(() => normalizeDue(bad, now), undefined, String(bad));
});

test('homework is done, late, done late or open', () => {
  const now = Date.parse('2027-01-10T12:00:00Z');
  assert.equal(homeworkState('2027-01-10', null, now), 'open', 'the whole day counts');
  assert.equal(homeworkState('2027-01-09', null, now), 'late');
  assert.equal(homeworkState('2027-01-09', '2027-01-09T20:00:00Z', now), 'done');
  assert.equal(homeworkState('2027-01-09', '2027-01-10T08:00:00Z', now), 'doneLate');
});

test('messages hold the link', () => {
  for (const language of ['en', 'ar']) {
    assert.match(joinMessage({ name: 'A', url: 'https://x.test/join/ABCD2345' }, language), /join\/ABCD2345$/);
    assert.match(reminderMessage({ student: 'Lina', lesson: 'Forks', date: '1/2', url: 'https://x.test/library' }, language), /Forks[\s\S]*library$/);
  }
});
