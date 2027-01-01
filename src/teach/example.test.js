import test from 'node:test';
import assert from 'node:assert/strict';
import { EXAMPLE } from './example.js';
import { pgnToCourse } from '../import/pgnCourse.js';

test('the example on the Teach page is a clean lesson with notes and arrows, in both languages', () => {
  for (const text of Object.values(EXAMPLE)) {
    const { chapters, errors } = pgnToCourse(text);
    assert.deepEqual(errors, []);
    const [step] = chapters[0].lessons[0].steps;
    assert.equal(step.moves.length, 13);
    assert.ok(step.moves.at(-1).san.startsWith('Nd5'));
    assert.equal(step.moves[5].arrows.length, 1, 'the arrow drawn after 3... Bg4');
    assert.equal(step.moves.at(-1).circles.length, 3);
    assert.ok(!step.moves[5].explanation.includes('%cal'));
  }
});
