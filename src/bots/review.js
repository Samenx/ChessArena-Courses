/**
 * Game review maths, from the engine scores the worker stored (server/bots/review.js):
 * how good each move was, each player's accuracy, and how to write scores and engine lines.
 * Pure, so it is tested and the marks can be tuned without analysing games again.
 * Scores are centipawns from White's side; mates are ±(100000 − moves to mate).
 */
import { Chess } from 'chess.js';

export const MATE = 100000;
export const isMate = cp => Math.abs(cp) > MATE - 1000;

/** White's chance of winning, 0–100, from a score (the curve chess.com and lichess use). */
export function winChance(cp) {
  const clamped = Math.max(-2000, Math.min(2000, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

/** Marks, best first. `max` is the most win chance (in points) a move may lose to earn the mark. */
export const MARKS = [
  { key: 'book', label: 'Book', glyph: '' },
  { key: 'brilliant', label: 'Brilliant', glyph: '!!', badge: true },
  { key: 'great', label: 'Great move', glyph: '!', badge: true },
  { key: 'best', label: 'Best', glyph: '★', badge: true },
  { key: 'excellent', label: 'Excellent', glyph: '', max: 2 },
  { key: 'good', label: 'Good', glyph: '', max: 5 },
  { key: 'inaccuracy', label: 'Inaccuracy', glyph: '?!', max: 10, badge: true },
  { key: 'mistake', label: 'Mistake', glyph: '?', max: 20, badge: true },
  { key: 'blunder', label: 'Blunder', glyph: '??', max: Infinity, badge: true },
];
export const markInfo = key => MARKS.find(mark => mark.key === key);

const fenKey = fen => fen.split(' ').slice(0, 4).join(' ');
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/**
 * A sacrifice: the moved piece (not a pawn or king) now stands where the opponent can take it for
 * less than it is worth, or where nothing defends it — and the move was not simply an equal trade.
 */
export function isSacrifice(chessAfter, move) {
  const value = VALUE[move.piece];
  if (value < 3) return false;
  if (move.captured && VALUE[move.captured] >= value) return false;
  const them = move.color === 'w' ? 'b' : 'w';
  const attackers = chessAfter.attackers(move.to, them);
  if (!attackers.length) return false;
  const cheapest = Math.min(...attackers.map(sq => VALUE[chessAfter.get(sq)?.type] ?? 9));
  const defended = chessAfter.attackers(move.to, move.color).length > 0;
  return cheapest < value || !defended;
}

/**
 * One entry per move: { ply, color, uci, loss, mark, accuracy }.
 * `positions[i]` is the analysis of the position after i moves (0 = the start).
 * `openings` maps a position (first four FEN fields) to an opening name; known positions are "book".
 */
export function classifyMoves(analysis, moves, openings = null) {
  const positions = analysis?.positions || [];
  const chess = new Chess();
  const out = [];
  let inBook = Boolean(openings);
  for (let i = 0; i < moves.length && i + 1 < positions.length; i++) {
    const uci = moves[i];
    const color = chess.turn();
    let played;
    try { played = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch { break; }
    const side = color === 'w' ? 1 : -1;
    const before = winChance(side * positions[i].cp);
    const after = winChance(side * positions[i + 1].cp);
    const loss = Math.max(0, before - after);
    const best = positions[i].lines?.[0]?.pv?.[0];
    inBook = inBook && Boolean(openings[fenKey(chess.fen())]);
    const second = positions[i].lines?.[1];
    // Only move: the engine's second choice gives away a lot more than its first.
    const onlyMove = best === uci && second && winChance(side * positions[i].lines[0].cp) - winChance(side * second.cp) >= 10;
    let mark;
    if (inBook) mark = 'book';
    else if ((best === uci || loss <= 2) && after >= 45 && before < 97 && isSacrifice(chess, played)) mark = 'brilliant';
    else if (onlyMove && before < 97) mark = 'great';
    else if (best && best === uci) mark = 'best';
    else mark = MARKS.find(m => m.max !== undefined && loss <= m.max).key;
    out.push({ ply: i + 1, color, uci, loss, mark, accuracy: moveAccuracy(loss) });
  }
  return out;
}

/** Accuracy of one move from the win chance it gave away (lichess's formula), 0–100. */
export function moveAccuracy(loss) {
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));
}

/** A player's accuracy over the game and how many inaccuracies, mistakes and blunders they made. */
export function summary(classified, color) {
  const own = classified.filter(move => move.color === color);
  const counted = own.filter(move => move.mark !== 'book');
  const accuracy = counted.length ? counted.reduce((sum, move) => sum + move.accuracy, 0) / counted.length : null;
  const count = key => own.filter(move => move.mark === key).length;
  return { accuracy: accuracy === null ? null : Math.round(accuracy * 10) / 10, inaccuracy: count('inaccuracy'), mistake: count('mistake'), blunder: count('blunder'), best: count('best') };
}

/** "+1.14", "−0.40", "0.00", "M3" (White mates), "−M2" (Black mates), "#" (mate on the board). */
export function formatEval(cp) {
  if (isMate(cp)) {
    const n = MATE - Math.abs(cp);
    if (n === 0) return '#';
    return `${cp < 0 ? '−' : ''}M${n}`;
  }
  const pawns = cp / 100;
  if (Math.abs(pawns) < 0.005) return '0.00';
  return `${pawns > 0 ? '+' : '−'}${Math.abs(pawns).toFixed(2)}`;
}

/**
 * An engine line in move notation: [{ text, san }] where text carries the move number when one is
 * written ("9.", "9..." for a line that starts with Black). Stops at the first move it cannot play.
 */
export function lineToSan(fen, pv = []) {
  let chess;
  try { chess = new Chess(fen); } catch { return []; }
  const out = [];
  for (const uci of pv) {
    const color = chess.turn();
    const number = chess.moveNumber();
    let move;
    try { move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch { break; }
    const prefix = color === 'w' ? `${number}.` : out.length === 0 ? `${number}...` : '';
    out.push({ prefix, san: move.san });
  }
  return out;
}
