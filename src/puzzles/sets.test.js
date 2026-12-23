import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePuzzleText } from '../import/puzzleText.js';
import { SETS, setText, starterText } from '../../server/lib/puzzles.js';
import { DEFAULT_CATALOG } from './themes.js';
import { RANKS, rankIndex } from './ranks.js';

test('the sets: two per category, rated, spread over the ranks, no puzzle twice', async () => {
  const seen = new Set(parsePuzzleText(await starterText()).puzzles.map(puzzle => puzzle.signature));
  const keys = DEFAULT_CATALOG.categories.map(category => category.key);
  assert.deepEqual([...SETS].sort(), [...keys, ...keys.map(key => `${key}-2`)].sort());
  for (const key of SETS) {
    const { puzzles, errors } = parsePuzzleText(await setText(key));
    assert.deepEqual(errors, [], key);
    assert.ok(puzzles.length >= (key.endsWith('-2') ? 590 : 350), key);
    const ranks = RANKS.map(() => 0);
    for (const puzzle of puzzles) {
      assert.ok(!seen.has(puzzle.signature), `${key}, line ${puzzle.line}: already in another pack`);
      seen.add(puzzle.signature);
      assert.equal(puzzle.language, 'both');
      assert.equal(puzzle.elo.max - puzzle.elo.min, 100);
      assert.equal(DEFAULT_CATALOG.theme(puzzle.themes[0]).category, key.replace(/-2$/, ''));
      ranks[rankIndex((puzzle.elo.min + puzzle.elo.max) / 2)] += 1;
    }
    assert.ok(Math.min(...ranks) >= 25, `${key}: puzzles for every rank, ${ranks}`);
  }
});
