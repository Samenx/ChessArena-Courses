/*
 * The practice computer's opening lines, built from a book's lessons: every move the book plays in a
 * line or an exercise becomes an edge "position → move". Positions are keyed without the move
 * counters, so the same position reached by another move order (a transposition) shares its moves.
 */
import { makeGame } from '../lib/chess.js';
import { stepsFromLesson } from '../courses/steps.js';

/**
 * A FEN without the halfmove clock and move number. It is read through chess.js first, so an
 * en-passant square that no pawn can use is dropped the same way whoever wrote the FEN.
 */
export function positionKey(fen) {
  let normal = String(fen || '').trim();
  try { normal = makeGame(normal).fen(); } catch { /* not a position: keyed as written */ }
  return normal.split(/\s+/).slice(0, 4).join(' ');
}

function addEdge(tree, fen, move) {
  const key = positionKey(fen);
  const uci = `${move.from}${move.to}${move.promotion || ''}`;
  let list = tree.get(key);
  if (!list) { list = []; tree.set(key, list); }
  const same = list.find(m => m.uci === uci);
  if (same) same.weight += 1;
  else list.push({ uci, san: move.san, weight: 1 });
}

/** Plays `sans` from `fen`, recording each move. Stops at the first move that cannot be played. */
function addLine(tree, fen, sans) {
  let game;
  try { game = makeGame(fen); } catch { return; }
  for (const san of sans) {
    const before = game.fen();
    let played;
    try { played = game.move(san); } catch { return; }
    if (!played) return;
    addEdge(tree, before, played);
  }
}

/** Exercise trees: only moves marked as accepted belong to the book's lines. */
function addExerciseNode(tree, game, node) {
  for (const child of node?.children || []) {
    if (!child?.san || child.accepted === false) continue;
    const before = game.fen();
    let played;
    try { played = game.move(child.san); } catch { continue; }
    if (!played) continue;
    addEdge(tree, before, played);
    addExerciseNode(tree, game, child);
    game.undo();
  }
}

function addStep(tree, step) {
  if (!step || typeof step !== 'object') return;
  if (step.fen && Array.isArray(step.moves) && step.moves.length) addLine(tree, step.fen, step.moves.map(m => m?.san).filter(Boolean));
  const exercise = step.exercise;
  if ((step.type === 'exercise' || step.type === 'draft-exercise') && exercise?.startingFen && exercise.root) {
    let game;
    try { game = makeGame(exercise.startingFen); } catch { return; }
    addExerciseNode(tree, game, exercise.root);
  }
}

/** Map<positionKey, [{ uci, san, weight }]> for the lessons of one book. */
export function buildPracticeTree(lessons) {
  const tree = new Map();
  for (const lesson of lessons || []) {
    let steps = [];
    try { steps = stepsFromLesson(lesson); } catch { steps = []; }
    for (const step of steps) addStep(tree, step);
  }
  for (const list of tree.values()) list.sort((a, b) => b.weight - a.weight);
  return tree;
}

/** What the settings panel shows: how many positions, and the first moves the book plays. */
export function summarizeTree(tree, startFen) {
  const first = tree.get(positionKey(startFen)) || [];
  let moves = 0;
  for (const list of tree.values()) moves += list.length;
  return { positions: tree.size, moves, firstMoves: first.map(m => m.san) };
}

/** One of the book's moves, chosen at random with the book's own weights. */
export function pickBookMove(moves, random = Math.random) {
  if (!moves?.length) return null;
  const total = moves.reduce((sum, m) => sum + (m.weight || 1), 0);
  let roll = random() * total;
  for (const m of moves) { roll -= m.weight || 1; if (roll < 0) return m; }
  return moves[moves.length - 1];
}
