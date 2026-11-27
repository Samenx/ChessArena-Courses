/*
 * Plain-language board set-up for the text template, so an author (or an AI writing a book)
 * can place exactly the pieces it wants without writing FEN:
 *
 *   Empty board
 *   White: e4
 *   White: Ke1, Qd1, e4; Black: Ke8, d5; Black to move
 *   White: King g1, Rook d1, Pawns f2 g2 h2; Black: King g8, Pawns f7 g7 h7
 *
 * Pieces: K Q R B N, or no letter for a pawn (P is also accepted); or the words King, Queen, Rook,
 * Bishop, Knight, Pawn (singular or plural) followed by one or more squares.
 * Sides are separated by “;” or “|”. The side to move defaults to White.
 */
import { EMPTY_FEN, writePlacement } from '../lib/chess.js';

const LETTERS = { K: 'k', Q: 'q', R: 'r', B: 'b', N: 'n', P: 'p' };
const WORDS = { king: 'k', kings: 'k', queen: 'q', queens: 'q', rook: 'r', rooks: 'r', bishop: 'b', bishops: 'b', knight: 'n', knights: 'n', pawn: 'p', pawns: 'p' };
const NAMES = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
const FIGURINES = { '♔': 'K', '♕': 'Q', '♖': 'R', '♗': 'B', '♘': 'N', '♙': 'P', '♚': 'K', '♛': 'Q', '♜': 'R', '♝': 'B', '♞': 'N', '♟': 'P' };

/** True when a position value is written as a set-up rather than a move reference or FEN. */
export function looksLikeSetup(value) {
  const s = String(value || '').trim();
  return /^(setup\b|set-up\b|empty(\s+board)?$|clear\s+board$|blank\s+board$)/i.test(s) || /(^|[;|]\s*)(white|black)\s*:/i.test(s);
}

/** Parse a set-up into a FEN. Returns { fen } or { error } with a message for the author. */
export function parseSetup(value) {
  let s = String(value || '').trim().replace(/^set-?up\s*[:—–-]?\s*/i, '');
  if (!s || /^(empty|clear|blank)(\s+board)?\.?$/i.test(s)) return { fen: EMPTY_FEN };
  s = s.replace(/^(empty|clear|blank)\s+board\s*(with|[:,;—–-])?\s*/i, '');

  const board = {};
  const where = {};
  let turn = null;
  const seen = { w: false, b: false };

  for (const rawPart of s.split(/[;|]/)) {
    const part = rawPart.trim().replace(/\.$/, '');
    if (!part) continue;
    const toMove = part.match(/^(?:(white|black)\s+to\s+(?:move|play)|to\s+(?:move|play)\s*:?\s*(white|black))$/i);
    if (toMove) { turn = (toMove[1] || toMove[2]).toLowerCase() === 'white' ? 'w' : 'b'; continue; }
    const side = part.match(/^(white|black)\s*:\s*(.*)$/i);
    if (!side) return { error: `“${part}” is not understood. Write each side as “White: Ke1, e4” and separate the sides with “;”.` };
    const color = side[1].toLowerCase() === 'white' ? 'w' : 'b';
    const colorName = color === 'w' ? 'White' : 'Black';
    if (seen[color]) return { error: `${colorName} is listed twice. Put all of ${colorName}’s pieces in one “${colorName}:” list.` };
    seen[color] = true;
    const list = side[2].trim();
    if (!list || /^(none|nothing|no pieces|-|—)$/i.test(list)) continue;
    let current = null; // piece type from a word such as "Pawns", applied to the squares after it
    const tokens = list.replace(/[♔♕♖♗♘♙♚♛♜♝♞♟]/g, c => FIGURINES[c]).split(/[\s,]+/).filter(t => t && !/^(and|&)$/i.test(t));
    for (const token of tokens) {
      const word = WORDS[token.toLowerCase().replace(/[:.]$/, '')];
      if (word) { current = word; continue; }
      const m = token.match(/^([KQRBNP])?([a-h][1-8])$/);
      if (!m) return { error: `“${token}” is not a piece on a square. Write pieces like Ke1, Nf3 or e4 (a pawn).` };
      const type = m[1] ? LETTERS[m[1]] : current || 'p';
      if (m[1]) current = null;
      const square = m[2];
      if (board[square]) return { error: `Square ${square} is used twice (${where[square]} and ${colorName} ${NAMES[type]}).` };
      if (type === 'p' && /[18]$/.test(square)) return { error: `A pawn cannot stand on ${square}: pawns are never on the first or last rank.` };
      board[square] = { color, type };
      where[square] = `${colorName} ${NAMES[type]}`;
    }
  }
  if (!seen.w && !seen.b) return { error: 'List the pieces as “White: …; Black: …”, or write “Empty board”.' };
  for (const color of ['w', 'b']) {
    if (Object.values(board).filter(p => p.color === color && p.type === 'k').length > 1) return { error: `${color === 'w' ? 'White' : 'Black'} has more than one king.` };
  }
  if (!turn) {
    // Default: White to move, unless only Black has pieces.
    const has = color => Object.values(board).some(p => p.color === color);
    turn = !has('w') && has('b') ? 'b' : 'w';
  }
  return { fen: writePlacement(board, `8/8/8/8/8/8/8/8 ${turn} - - 0 1`) };
}
