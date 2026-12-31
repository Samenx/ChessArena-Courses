import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { NOTES, NOTE_NEEDS, MORE_NOTES, noteFits } from '../../scripts/puzzle-notes.mjs';
import { SETS, notesIn, setText, starterText, withNotes } from '../../server/lib/puzzles.js';

const field = (block, key) => block.match(new RegExp(`^${key}: (.*)$`, 'm'))?.[1] || '';

test('a tip that names a piece or an event fits the solution it stands under', async () => {
  const known = new Set([...Object.values(NOTES), ...Object.values(MORE_NOTES)].flat().map(note => note[0]));
  for (const english of Object.keys(NOTE_NEEDS)) assert.ok(known.has(english), `No such tip: ${english}`);
  const wrong = [];
  for (const text of await Promise.all([starterText(), ...SETS.map(setText)])) {
    for (const block of text.split(/^## PUZZLE:/m).slice(1)) {
      const english = field(block, 'NOTE').split(' || ')[0];
      assert.ok(known.has(english), english);
      if (!NOTE_NEEDS[english]) continue;
      const game = new Chess(field(block, 'POSITION'));
      game.move(field(block, 'OPPONENT PLAYS'));
      const line = field(block, 'LINE').replace(/\{.*?\}/g, '').trim().split(/\s+/).map(san => {
        const before = game.fen(), move = game.move(san);
        return { ...move, before, after: game.fen() };
      });
      if (!noteFits(english, line)) wrong.push(`${field(block, 'SOURCE')}: ${english}`);
    }
  }
  assert.deepEqual(wrong, []);
});

test('corrected tips replace the shipped ones and leave an edited tip alone', () => {
  const file = (a, b) => `# PACK: x\n\n## PUZZLE:\nNOTE: ${a}\nSOURCE: Lichess puzzle A\n\n## PUZZLE:\nNOTE: ${b}\nSOURCE: Lichess puzzle B\n`;
  const notes = notesIn(file('Right || صح', 'Fine || جيد'));
  assert.equal(notes.get('Lichess puzzle A'), 'Right || صح');
  assert.equal(withNotes(file('Fine || قديم', 'My own words'), notes, new Set(['Right', 'Fine'])), file('Right || صح', 'My own words'));
});
