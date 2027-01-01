/** The position at the top of the Teach page: the visitor plays the student, and the coach's own words answer. Légal's mate. */
import { Chess } from 'chess.js';

const at = moves => { const game = new Chess(); for (const san of moves) game.move(san); return game.fen(); };
const BEFORE = ['e4', 'e5', 'Nf3', 'd6', 'Bc4', 'Bg4', 'Nc3', 'g6'];
export const START = at(BEFORE);
export const PIN = [{ from: 'g4', to: 'd1', color: 'red' }];

/** After the right move the rest plays itself: [{ fen, from, to, note }]. Notes are translated where they are shown. */
export const LINE = (() => {
  const game = new Chess(START);
  return [
    ['Nxe5', 'Yes! You let the queen go. The pin was never real.'],
    ['Bxd1', 'Black takes the queen. Now watch the king.'],
    ['Bxf7+', 'Check. The king has only one square.'],
    ['Ke7', 'And there it walks into the trap.'],
    ['Nd5#', 'Mate with three small pieces, and the queen was not needed.'],
  ].map(([san, note]) => { const move = game.move(san); return { fen: game.fen(), from: move.from, to: move.to, note }; });
})();

export const ASK = 'Black says my knight cannot move, because the queen stands behind it. Do you believe that? Play White’s move.';

/** What the coach wrote for a move: { right } or { note }; null when the move is not legal. */
export function answerTo(from, to) {
  const game = new Chess(START);
  let move;
  try { move = game.move({ from, to, promotion: 'q' }); } catch { return null; }
  if (move.san === 'Nxe5') return { right: true };
  if (move.san === 'Bxf7+') return { note: 'Good eye, f7 is the weak square! This wins a pawn. But one move first makes it win the game.' };
  if (move.from === 'f3') return { note: 'The right knight, but the wrong square. Black takes your queen and nothing happens. Where can it also threaten something?' };
  if (move.from === 'd1') return { note: 'You moved the queen to safety. What if she does not need saving?' };
  if (move.san === 'h3') return { note: 'You ask the bishop a question, and Black gets time to answer. Look for something stronger.' };
  return { note: 'A calm move, but Black gets time. Look at the knight on f3 again. Is it really stuck?' };
}
