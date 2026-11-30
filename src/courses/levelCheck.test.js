import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { LEVEL_PUZZLES, levelFromScore } from './levelCheck.js';
import { createExerciseState, playExerciseMove, validateExercise } from '../chess/exercise.js';

test('every level-check puzzle is valid and its answer finishes it', () => {
  for (const step of LEVEL_PUZZLES) {
    validateExercise(step.exercise);
    let state = createExerciseState(step.exercise);
    let node = step.exercise.root.children[0];
    while (node && !state.complete) {
      const result = playExerciseMove(step.exercise, state, node.san);
      assert.equal(result.accepted, true, `${step.id}: ${node.san}`);
      state = result.state;
      node = node.children?.[0]?.children?.[0];
    }
    assert.equal(state.complete, true, step.id);
  }
});

test('the mates are really mate', () => {
  for (const step of LEVEL_PUZZLES.filter(item => /Checkmate/.test(item.title))) {
    const game = new Chess(step.exercise.startingFen);
    let node = step.exercise.root.children[0];
    while (node) { game.move(node.san); node = node.children?.[0]; }
    assert.equal(game.isCheckmate(), true, step.id);
  }
});

test('score to level', () => {
  assert.equal(levelFromScore(0), 'Beginner');
  assert.equal(levelFromScore(2), 'Intermediate');
  assert.equal(levelFromScore(5), 'Advanced');
});
