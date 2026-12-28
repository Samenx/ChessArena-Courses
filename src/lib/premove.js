/**
 * Premoves: a move chosen while the opponent is still thinking, played the moment they answer.
 * Nobody knows the opponent's move yet, so these are the squares the piece could possibly reach
 * after it, not only the legal ones. The real rules decide when the premove is played.
 */
import { readPlacement } from './chess.js';

const STRAIGHT = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIAGONAL = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const SLIDES = { r: STRAIGHT, b: DIAGONAL, q: [...STRAIGHT, ...DIAGONAL] };

const name = (file, rank) => (file < 0 || file > 7 || rank < 0 || rank > 7 ? null : String.fromCharCode(97 + file) + (rank + 1));

/** Squares the piece on `square` may be premoved to. */
export function premoveTargets(fen, square) {
  const board = readPlacement(fen);
  const piece = board[square];
  if (!piece) return [];
  const file = square.charCodeAt(0) - 97, rank = Number(square[1]) - 1;
  const own = sq => board[sq]?.color === piece.color;
  const steps = list => list.map(([f, r]) => name(file + f, rank + r)).filter(Boolean);

  if (SLIDES[piece.type]) {
    const out = [];
    for (const [f, r] of SLIDES[piece.type]) {
      // Enemy pieces may move away. Our own piece stays in the way, but may be taken: then we recapture there.
      for (let i = 1, sq; (sq = name(file + f * i, rank + r * i)); i++) { out.push(sq); if (own(sq)) break; }
    }
    return out;
  }
  if (piece.type === 'n') return steps(KNIGHT);
  if (piece.type === 'k') {
    const out = steps([...STRAIGHT, ...DIAGONAL]);
    const rights = String(fen).split(' ')[2] || '-';
    const row = piece.color === 'w' ? 1 : 8;
    const clear = files => files.every(f => !own(f + row));
    if (square === `e${row}`) {
      if (rights.includes(piece.color === 'w' ? 'K' : 'k') && clear(['f', 'g'])) out.push(`g${row}`);
      if (rights.includes(piece.color === 'w' ? 'Q' : 'q') && clear(['d', 'c', 'b'])) out.push(`c${row}`);
    }
    return out;
  }
  // Pawns: forward unless our own piece is in front, and both captures, since a piece may land there.
  const up = piece.color === 'w' ? 1 : -1;
  const out = steps([[-1, up], [1, up]]);
  const one = name(file, rank + up);
  if (one && !own(one)) {
    out.push(one);
    const two = rank === (piece.color === 'w' ? 1 : 6) ? name(file, rank + 2 * up) : null;
    if (two && !own(two)) out.push(two);
  }
  return out;
}
