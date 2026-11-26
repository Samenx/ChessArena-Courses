import { Chess } from 'chess.js';

export const START_FEN = new Chess().fen();
export const EMPTY_FEN = '8/8/8/8/8/8/8/8 w - - 0 1';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const isUuid = value => typeof value === 'string' && UUID_RE.test(value);

/** RFC 4122 v4 id; falls back when crypto.randomUUID is unavailable (non-secure origins). */
export function uuid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function turnOf(fen) {
  return String(fen || '').split(' ')[1] === 'b' ? 'b' : 'w';
}

export function safeGame(fen) {
  try {
    return new Chess(fen || undefined);
  } catch {
    return null;
  }
}

/** Board map keyed by square, read straight from the FEN placement so illegal set-ups can be edited. */
export function readPlacement(fen) {
  const board = {};
  String(fen || '').split(' ')[0].split('/').forEach((row, rowIndex) => {
    let file = 0;
    for (const cell of row) {
      if (/\d/.test(cell)) { file += Number(cell); continue; }
      board[`${'abcdefgh'[file]}${8 - rowIndex}`] = { color: cell === cell.toUpperCase() ? 'w' : 'b', type: cell.toLowerCase() };
      file += 1;
    }
  });
  return board;
}

export function writePlacement(board, fen) {
  const fields = String(fen || EMPTY_FEN).split(' ');
  fields[0] = Array.from({ length: 8 }, (_, rowIndex) => {
    let row = '';
    let empty = 0;
    for (let file = 0; file < 8; file++) {
      const piece = board[`${'abcdefgh'[file]}${8 - rowIndex}`];
      if (!piece) { empty += 1; continue; }
      if (empty) { row += empty; empty = 0; }
      row += piece.color === 'w' ? piece.type.toUpperCase() : piece.type;
    }
    return row + (empty || '');
  }).join('/');
  while (fields.length < 6) fields.push(fields.length === 4 ? '0' : fields.length === 5 ? '1' : '-');
  return fields.join(' ');
}

/** Replace side-to-move / castling fields while keeping the placement. */
export function withFenFields(fen, { turn, castling, enPassant } = {}) {
  const f = String(fen || EMPTY_FEN).split(' ');
  while (f.length < 6) f.push('-');
  if (turn) f[1] = turn;
  if (castling !== undefined) f[2] = castling || '-';
  if (enPassant !== undefined) f[3] = enPassant || '-';
  if (!/^\d+$/.test(f[4])) f[4] = '0';
  if (!/^\d+$/.test(f[5])) f[5] = '1';
  return f.join(' ');
}

/** Drop castling rights the placement cannot support, so chess.js accepts the position. */
export function sanitizeCastling(fen) {
  const board = readPlacement(fen);
  const has = (sq, color, type) => board[sq]?.color === color && board[sq]?.type === type;
  const rights = (String(fen).split(' ')[2] || '-').replace('-', '').split('').filter(r =>
    (r === 'K' && has('e1', 'w', 'k') && has('h1', 'w', 'r')) ||
    (r === 'Q' && has('e1', 'w', 'k') && has('a1', 'w', 'r')) ||
    (r === 'k' && has('e8', 'b', 'k') && has('h8', 'b', 'r')) ||
    (r === 'q' && has('e8', 'b', 'k') && has('a8', 'b', 'r')));
  return withFenFields(fen, { castling: rights.join('') || '-', enPassant: '-' });
}

/** Explain why a set-up position cannot be played from, or return '' when it is legal. */
export function positionProblem(fen) {
  const pieces = Object.values(readPlacement(fen));
  const kings = color => pieces.filter(p => p.type === 'k' && p.color === color).length;
  if (kings('w') !== 1 || kings('b') !== 1) return 'Place exactly one king of each colour.';
  const board = readPlacement(fen);
  if (Object.entries(board).some(([sq, p]) => p.type === 'p' && /[18]$/.test(sq))) return 'Pawns cannot stand on the first or last rank.';
  const game = safeGame(fen);
  if (!game) return 'This position is not legal.';
  const opponentInCheck = safeGame(withFenFields(fen, { turn: turnOf(fen) === 'w' ? 'b' : 'w', enPassant: '-' }))?.inCheck();
  if (opponentInCheck) return `The side not to move is in check. Switch who is to move.`;
  return '';
}

/** Parse PGN, SAN, or coordinate notation from a start position into verbose moves. */
export function parseMoveText(text, startFen = START_FEN) {
  const source = String(text || '').trim();
  if (!source) throw new Error('Enter some chess notation first.');
  if (!startFen || startFen === START_FEN) {
    try {
      const pgn = new Chess();
      pgn.loadPgn(source);
      if (pgn.history().length) return { moves: pgn.history({ verbose: true }), startFen: START_FEN };
    } catch { /* fall through to token parsing */ }
  }
  const game = new Chess(startFen || undefined);
  const tokens = source.replace(/\{[^}]*\}|\([^)]*\)|\$\d+/g, ' ').replace(/\d+\.(\.\.)?/g, ' ').split(/[\s,;]+/).filter(Boolean)
    .filter(token => !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(token));
  for (const token of tokens) {
    const coord = token.match(/^([a-h][1-8])[-x]?([a-h][1-8])([qrbn])?$/i);
    let move = null;
    try {
      move = coord
        ? game.move({ from: coord[1].toLowerCase(), to: coord[2].toLowerCase(), promotion: coord[3]?.toLowerCase() })
        : game.move(token.replace(/[+#?!]+$/g, ''));
    } catch { move = null; }
    if (!move) throw new Error(`“${token}” is not a legal move here.`);
  }
  return { moves: game.history({ verbose: true }), startFen: startFen || START_FEN };
}

/** Build the stored line representation: each step keeps the FEN *before* the move. */
export function lineFromMoves(startFen, sans, notes = []) {
  const game = new Chess(startFen);
  return sans.map((san, index) => {
    const fen = game.fen();
    const played = game.move(san);
    return { san: played.san, color: played.color, fen, explanation: notes[index] || '' };
  });
}

export function fenAfter(startFen, moves, count) {
  const game = safeGame(startFen) || new Chess();
  for (const move of (moves || []).slice(0, count)) {
    try { game.move(move.san); } catch { break; }
  }
  return game.fen();
}

export function lastMoveSquares(startFen, moves, count) {
  if (!count) return null;
  const game = safeGame(startFen) || new Chess();
  let last = null;
  for (const move of (moves || []).slice(0, count)) {
    try { last = game.move(move.san); } catch { break; }
  }
  return last ? [last.from, last.to] : null;
}

/** "1. e4 e5 2. Nf3" style label for a move at index from a starting FEN. */
export function moveLabel(startFen, index, san) {
  const fields = String(startFen || START_FEN).split(' ');
  const blackFirst = fields[1] === 'b';
  const fullStart = Number(fields[5]) || 1;
  const ply = index + (blackFirst ? 1 : 0);
  const number = fullStart + Math.floor(ply / 2);
  const isWhite = ply % 2 === 0;
  return { number, isWhite, text: isWhite ? `${number}. ${san}` : index === 0 ? `${number}… ${san}` : san };
}
