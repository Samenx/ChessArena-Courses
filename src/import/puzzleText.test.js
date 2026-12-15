import test from 'node:test';
import assert from 'node:assert/strict';
import { parseElo, parsePuzzleText } from './puzzleText.js';
import { PUZZLE_EXAMPLE_TEXT, PUZZLE_LABELS, PACK_LABELS, puzzleSyntax, puzzleTemplateText } from './puzzleTemplate.js';
import { DEFAULT_CATALOG } from '../puzzles/themes.js';
import { safeGame } from '../lib/chess.js';

const file = (body, top = 'CATEGORY: Forks\nELO: 300-400') => `TEMPLATE: Chess Arena Puzzle Template 1.0\n# PACK: Test\n${top}\n${body}`;
const FORK = '## PUZZLE: A\nPOSITION: White: Kg1, Nd5; Black: Ke8, Ra8\n';

test('the template and the example import without a single problem', () => {
  for (const text of [puzzleTemplateText(), PUZZLE_EXAMPLE_TEXT]) {
    const { errors, puzzles } = parsePuzzleText(text);
    assert.deepEqual(errors, []);
    assert.ok(puzzles.length >= 2);
  }
});
test('the guide explains every label and every category', () => {
  const guide = JSON.stringify(puzzleSyntax(DEFAULT_CATALOG));
  for (const label of [...PACK_LABELS, ...PUZZLE_LABELS]) assert.ok(guide.includes(`${label}:`), label);
  for (const theme of DEFAULT_CATALOG.themes) assert.ok(puzzleTemplateText().includes(theme.name), theme.name);
});
test('Elo ranges, single numbers and open ranges', () => {
  assert.deepEqual(parseElo('300 - 400'), { min: 300, max: 400 });
  assert.deepEqual(parseElo('350'), { min: 300, max: 400 });
  assert.deepEqual(parseElo('2000+'), { min: 2000, max: 2400 });
  for (const bad of ['', 'easy', '400-300', '9000']) assert.equal(parseElo(bad), null, bad);
});
test('a puzzle takes the pack’s category and Elo, or its own', () => {
  const { puzzles } = parsePuzzleText(file(`${FORK}CORRECT MOVES: Nc7\n## PUZZLE: B\nCATEGORY: Back rank, checkmate in 1\nELO: 900\nPOSITION: White: Kg1, Rd1; Black: Kg8, f7, g7, h7\nANSWER: Rd8`));
  assert.deepEqual(puzzles.map(p => p.themes), [['fork'], ['backrank', 'mate1']]);
  assert.deepEqual(puzzles[1].elo, { min: 850, max: 950 });
});
test('arrows follow the moves, wrong moves too', () => {
  const { puzzles, errors } = parsePuzzleText(file(`${FORK}LINE: 7. Nc7+ {Both. [%cal Rc7a8]} Kd7 8. Nxa8\nWRONG MOVES:\n- Nf6+: No. [%csl Rf6]\nSOLUTION ARROWS: c7-a8 red`));
  assert.deepEqual(errors, []);
  const [good, bad] = [...puzzles[0].step.exercise.root.children].sort(a => (a.accepted ? -1 : 1));
  assert.deepEqual(good.arrows, [{ from: 'c7', to: 'a8', color: 'red' }]);
  assert.equal(good.explanation, 'Both.');
  assert.deepEqual(bad.circles, [{ square: 'f6', color: 'red' }]);
  assert.equal(puzzles[0].step.solutionArrows.length, 1);
});
test('the opponent’s last move is played first', () => {
  const { puzzles } = parsePuzzleText(file('## PUZZLE: Q\nCATEGORY: Checkmate in one\nPOSITION: After 1. e4 e5 2. Bc4 Nc6 3. Qh5\nOPPONENT PLAYS: Nf6\nCORRECT MOVES: Qxf7'));
  assert.equal(puzzles[0].step.leadIn.san, 'Nf6');
  assert.equal(safeGame(puzzles[0].step.exercise.startingFen).turn(), 'w');
});
test('problems name their line and say what to do', () => {
  const problems = (body, top) => parsePuzzleText(file(body, top)).errors.map(e => `${e.line}: ${e.message}`).join('\n');
  assert.match(problems(`${FORK}CORRECT MOVES: Nc8`), /7: “Nc8” is not a legal move/);
  assert.match(problems(`${FORK}CATEGORY: Magic\nCORRECT MOVES: Nc7`), /“Magic” is not a category/);
  assert.match(problems(`${FORK}CORRECT MOVES: Nc7`, ''), /no CATEGORY[\s\S]*no ELO/);
  assert.match(problems(`${FORK}CATEGORY: Checkmate in one\nCORRECT MOVES: Nc7`), /Nc7\+ is not checkmate/);
  assert.match(problems(`${FORK}CATEGORY: Checkmate in two\nCORRECT MOVES: Nc7`), /does not end in checkmate/);
  assert.match(problems(`${FORK}CORRECT MOVES: Nc7\n${FORK}CORRECT MOVES: Nc7`), /same puzzle as the one on line 5/);
  assert.match(problems(`${FORK}Find it\nCORRECT MOVES: Nc7`), /./);
  assert.match(parsePuzzleText('TEMPLATE: Chess Arena Book Template 1.2\n# BOOK: X').errors[0].message, /book file/);
});
