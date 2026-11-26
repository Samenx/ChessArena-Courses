import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_HOME, normalizeHome } from './home.js';

test('the default home settings are valid and round-trip', () => {
  const home = normalizeHome(JSON.parse(JSON.stringify(DEFAULT_HOME)));
  assert.equal(home.title, DEFAULT_HOME.title);
  assert.equal(home.puzzle.exercise.root.children[0].san, 'Rd8#');
});

test('rejects missing headline, unknown button targets, and broken puzzles', () => {
  const base = JSON.parse(JSON.stringify(DEFAULT_HOME));
  assert.throws(() => normalizeHome({ ...base, title: '  ' }), /Headline is required/);
  assert.throws(() => normalizeHome({ ...base, primaryTarget: 'javascript:alert(1)' }), /known page/);
  const noAnswer = JSON.parse(JSON.stringify(base));
  noAnswer.puzzle.exercise.root.children = [];
  assert.throws(() => normalizeHome(noAnswer), /correct move/);
  const illegal = JSON.parse(JSON.stringify(base));
  illegal.puzzle.exercise.root.children[0].san = 'Qh5';
  assert.throws(() => normalizeHome(illegal), /puzzle/);
});

test('the puzzle can be hidden and the second button left empty', () => {
  const home = normalizeHome({ ...JSON.parse(JSON.stringify(DEFAULT_HOME)), showPuzzle: false, secondaryLabel: '' });
  assert.equal(home.showPuzzle, false);
  assert.equal(home.secondaryLabel, '');
});
