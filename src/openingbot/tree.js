/*
 * The practice computer's opening lines, built from a book's lessons: every move the book plays in a
 * line or an exercise becomes an edge "position → move". Positions are keyed without the move
 * counters, so the same position reached by another move order (a transposition) shares its moves.
 */
import { makeGame, START_FEN } from '../lib/chess.js';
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

/**
 * One tree per lesson as well as the whole book's: { book, lessons: Map<lessonId, tree> }.
 * The book's tree is the union of the lessons'.
 */
export function buildPracticeTrees(lessons) {
  const book = new Map();
  const byLesson = new Map();
  const sides = new Map(); // lesson id → the side its boards are shown from
  for (const lesson of lessons || []) {
    let steps = [];
    try { steps = stepsFromLesson(lesson); } catch { steps = []; }
    const own = new Map();
    let black = 0, white = 0;
    for (const step of steps) {
      addStep(book, step); addStep(own, step);
      if (step?.userColor === 'b') black += 1; else if (step?.userColor === 'w') white += 1;
    }
    for (const list of own.values()) list.sort((a, b) => b.weight - a.weight);
    if (lesson?.id != null && own.size) {
      byLesson.set(String(lesson.id), own);
      sides.set(String(lesson.id), black > white ? 'b' : 'w');
    }
  }
  for (const list of book.values()) list.sort((a, b) => b.weight - a.weight);
  return { book, lessons: byLesson, sides };
}

/** The position after `uci` from a position key, or null when the move cannot be played. */
export function keyAfter(key, uci) {
  try {
    const game = makeGame(`${key} 0 1`);
    const played = game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined });
    return played ? positionKey(game.fen()) : null;
  } catch { return null; }
}

/** The most-played path from `key` through `tree`, as moves [{ uci, san }]. */
export function mainLine(tree, key = positionKey(START_FEN), limit = 80) {
  const out = [];
  const seen = new Set();
  while (out.length < limit && !seen.has(key)) {
    seen.add(key);
    const best = tree.get(key)?.[0];
    if (!best) break;
    const next = keyAfter(key, best.uci);
    if (!next) break;
    out.push({ uci: best.uci, san: best.san });
    key = next;
  }
  return out;
}

export const MIN_LINE_PLIES = 4;

/**
 * A lesson as a line to play from the first move. A lesson that starts later (after 3.Bc4, say) is
 * reached through the book's own moves: the shortest path from the start in the book's tree to a
 * position the lesson teaches becomes the line's opening moves. Null when the lesson cannot be
 * reached from the start or teaches too few moves to play.
 * Returns { tree, main: [{ uci, san }], prefix } where `tree` holds the lesson's moves and the path.
 */
export function lessonLine(bookTree, lessonTree, maxDepth = 40) {
  const start = positionKey(START_FEN);
  let entry = null;
  let path = [];
  if (lessonTree.has(start)) entry = start;
  else {
    const seen = new Set([start]);
    let frontier = [{ key: start, path: [] }];
    while (frontier.length && !entry) {
      const next = [];
      for (const node of frontier) {
        if (node.path.length >= maxDepth) continue;
        for (const move of bookTree.get(node.key) || []) {
          const child = keyAfter(node.key, move.uci);
          if (!child || seen.has(child)) continue;
          seen.add(child);
          const childPath = [...node.path, { key: node.key, move }];
          if (lessonTree.has(child)) { entry = child; path = childPath; break; }
          next.push({ key: child, path: childPath });
        }
        if (entry) break;
      }
      if (seen.size > 20000) break;
      frontier = next;
    }
  }
  if (!entry) return null;
  const own = mainLine(lessonTree, entry);
  const main = [...path.map(p => ({ uci: p.move.uci, san: p.move.san })), ...own];
  if (main.length < MIN_LINE_PLIES || !own.length) return null;
  const tree = new Map(lessonTree);
  for (const step of path) tree.set(step.key, [{ uci: step.move.uci, san: step.move.san, weight: 1 }]);
  return { tree, main, prefix: path.length };
}

/**
 * Whether a game played the line to its end: every move up to a position the line has no move
 * for was one of the line's moves. A game that left the line earlier did not complete it.
 */
export function playedLineToEnd(tree, ucis) {
  let key = positionKey(START_FEN);
  for (let i = 0; i <= ucis.length; i += 1) {
    const moves = tree.get(key);
    if (!moves?.length) return i >= MIN_LINE_PLIES;
    if (i === ucis.length) return false;
    if (!moves.some(m => m.uci === ucis[i])) return false;
    key = keyAfter(key, ucis[i]);
    if (!key) return false;
  }
  return false;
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
