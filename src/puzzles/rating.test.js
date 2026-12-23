import test from 'node:test';
import assert from 'node:assert/strict';
import { RANKS, placeOf } from './ranks.js';
import { MIN_RD, START_RATING, START_RD, applyResult, freshPlayer, puzzleDrift, ratingChange, seedDeviation, targetRating } from './rating.js';
import { DEFAULT_CATALOG, catalogOf, checkCatalog } from './themes.js';
import { localizeStep, pickLanguage } from './text.js';

test('harder puzzles pay more, easier ones cost more, a hint is a draw', () => {
  const win = puzzle => ratingChange({ rating: 1000, puzzle, played: 50, result: 'win' });
  const loss = puzzle => ratingChange({ rating: 1000, puzzle, played: 50, result: 'loss' });
  assert.ok(win(1200) > win(1000) && win(1000) > win(600) && win(600) >= 1);
  assert.ok(loss(600) < loss(1000) && loss(1000) < loss(1600) && loss(2500) <= -1);
  assert.equal(ratingChange({ rating: 1000, puzzle: 1000, played: 50, result: 'draw' }), 0);
  assert.ok(ratingChange({ rating: 1000, puzzle: 1000, played: 50, result: 'win', called: true }) > win(1000));
});
test('a player’s record grows with every puzzle', () => {
  let { player, delta } = applyResult(freshPlayer(700), { puzzle: 720, result: 'win', title: 'x' });
  assert.equal(player.rating, 700 + delta);
  ({ player } = applyResult(player, { puzzle: 720, result: 'loss' }));
  assert.deepEqual([player.played, player.won, player.streak, player.bestStreak, player.bestWin], [2, 1, 0, 1, 720]);
});
test('a puzzle’s rating stays inside its author’s range', () => {
  assert.equal(puzzleDrift({ rating: 2000, puzzle: 400, result: 'loss', min: 300, max: 400 }), 400);
  assert.ok(puzzleDrift({ rating: 350, puzzle: 350, result: 'win', min: 300, max: 400 }) < 350);
});
test('the Studio’s categories join the built-in ones', () => {
  const own = DEFAULT_CATALOG.categories.map(({ key, name, color, themes }) => ({ key, name, color, themes: themes.map(theme => ({ ...theme })) }));
  own[0].themes[0].name = 'Mate now';
  own.push({ key: 'club', name: 'Club night', nameAr: 'ليلة النادي', color: 'teal', themes: [{ key: 'club-traps', name: 'Club traps', nameAr: 'فخاخ النادي', names: ['house trap'] }, ...own[1].themes.splice(0, 1)] });
  own[2].themes.pop(); // missing: as if a later version had added it
  const { categories, error } = checkCatalog(own);
  assert.equal(error, undefined);
  const catalog = catalogOf({ categories });
  assert.equal(catalog.themes.length, DEFAULT_CATALOG.themes.length + 1);
  for (const name of ['Mate now', 'checkmate in one', 'mate in 1']) assert.equal(catalog.find(name).key, 'mate1', name);
  for (const name of ['Club traps', 'house trap', 'فخاخ النادي']) assert.equal(catalog.find(name).key, 'club-traps', name);
  assert.deepEqual([catalog.theme('fork').category, catalog.theme('fork').color, catalog.theme('counter').category, catalog.find('')], ['club', 'teal', 'defend', null]);
});
test('categories that cannot work are refused', () => {
  const one = themes => [{ key: 'a1', name: 'A', themes }];
  assert.ok(checkCatalog([]).error);
  assert.ok(checkCatalog([{ key: 'a1', name: ' ', themes: [] }]).error);
  assert.match(checkCatalog(one([{ key: 'x1', name: 'Same' }, { key: 'x2', name: 'same' }])).error, /Two/);
  assert.match(checkCatalog(one([{ key: 'x1', name: 'One, two' }])).error, /comma/);
  assert.ok(checkCatalog(one([{ key: 'mixed', name: 'Mixed' }])).error, 'a reserved address');
});
test('each reader gets their language, whichever comes first', () => {
  assert.equal(pickLanguage('Fork || شوكة', 'ar'), 'شوكة');
  assert.equal(pickLanguage('شوكة || Fork', 'en'), 'Fork');
  assert.equal(pickLanguage('Fork', 'ar'), 'Fork');
  const step = localizeStep({ title: 'A || ب', exercise: { hint: '', incorrectFeedback: '', root: { children: [{ explanation: 'C || ج', feedback: '', children: [] }] } } }, 'ar');
  assert.deepEqual([step.title, step.exercise.root.children[0].explanation], ['ب', 'ج']);
});
test('everyone starts at the bottom; a strong player climbs out of it fast, and the top is a long way up', () => {
  assert.equal(placeOf(START_RATING).index, 0);
  const winsTo = goal => { let player = freshPlayer(START_RATING), wins = 0; while (player.rating < goal) { ({ player } = applyResult(player, { puzzle: player.rating + 20, result: 'win' })); wins += 1; } return wins; };
  const [low, high] = [winsTo(1300), winsTo(2000)];
  assert.ok(low <= 22, `${low} wins in a row to reach 1300`);
  assert.ok(high >= 55, `${high} wins in a row to reach 2000`);
});
test('Glicko-2: the first results move a lot, then the steps settle', () => {
  const first = applyResult(freshPlayer(START_RATING), { puzzle: START_RATING, result: 'win' });
  assert.ok(first.delta > 100, `first win ${first.delta}`);
  assert.ok(first.player.rd < START_RD);
  let player = freshPlayer(START_RATING);
  for (let i = 0; i < 80; i++) ({ player } = applyResult(player, { puzzle: player.rating, result: i % 2 ? 'win' : 'loss' }));
  assert.ok(player.rd >= MIN_RD && player.rd < 80, `rd ${player.rd}`);
  const step = ratingChange({ ...player, puzzle: player.rating, result: 'win' });
  assert.ok(step >= 6 && step <= 16, `a settled win ${step}`);
  assert.equal(ratingChange({ ...player, puzzle: player.rating, result: 'draw' }), 0, 'a hint against an equal puzzle is a draw');
});
test('players from before stored deviations get one from how much they played', () => {
  assert.equal(seedDeviation(0), START_RD);
  assert.ok(seedDeviation(10) < seedDeviation(2) && seedDeviation(500) < MIN_RD + 2);
  const veteran = ratingChange({ rating: 1000, played: 300, puzzle: 1000, result: 'win' });
  const newcomer = ratingChange({ rating: 1000, played: 0, puzzle: 1000, result: 'win' });
  assert.ok(newcomer > veteran * 4, `${newcomer} against ${veteran}`);
});
test('the ranks follow each other, and the last one has no next', () => {
  for (const [i, rank] of RANKS.entries()) { assert.equal(placeOf(rank.from).index, i); if (i) assert.equal(placeOf(rank.from - 1).index, i - 1); }
  assert.deepEqual([placeOf(495).left, placeOf(495).next.key, placeOf(2600).next], [5, 'knight', null]);
});
