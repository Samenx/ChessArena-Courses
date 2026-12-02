/*
 * Chess knowledge for player profiling: position keys, game stage, position context, and
 * per-move facts including rule-based tactical motif detection. Pure functions over chess.js.
 *
 * Motif detection is static (it looks at the board right after the move). Forks, pins,
 * discovered attacks, sacrifices, Greek gift, f7/f2 strikes, back-rank checks, exchange
 * sacrifices, pawn breaks and pawn storms are detected directly. "zwischenzug" is approximate.
 * Decoys and deflections are not detected.
 */
import { Chess } from 'chess.js';

export const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const FILES = 'abcdefgh';
const sq = (f, r) => FILES[f] + (r + 1);
const fileOf = s => FILES.indexOf(s[0]);
const rankOf = s => Number(s[1]) - 1;
const other = c => (c === 'w' ? 'b' : 'w');

export const posKey = fen => fen.split(' ').slice(0, 4).join(' ');

export function pieceList(chess) {
  const out = [];
  for (const row of chess.board()) for (const p of row) if (p) out.push(p);
  return out;
}

export function materialKey(chess) {
  const count = { w: { q: 0, r: 0, b: 0, n: 0, p: 0 }, b: { q: 0, r: 0, b: 0, n: 0, p: 0 } };
  for (const p of pieceList(chess)) if (p.type !== 'k') count[p.color][p.type]++;
  const side = c => `Q${count[c].q}R${count[c].r}B${count[c].b}N${count[c].n}P${count[c].p}`;
  return `${side('w')}/${side('b')}`;
}

/** Pawn skeleton plus side to move: positions with the same structure are "similar". */
export function structKey(chess) {
  const w = [], b = [];
  for (const p of pieceList(chess)) if (p.type === 'p') (p.color === 'w' ? w : b).push(p.square);
  return `${w.sort().join('')}|${b.sort().join('')}|${chess.turn()}`;
}

function material(chess, color) {
  let total = 0;
  for (const p of pieceList(chess)) if (p.color === color) total += VALUE[p.type];
  return total;
}

/** Game stage from the material on the board, not the move number (after the Lichess divider). */
export function phaseOf(chess, ply = 0) {
  const pieces = pieceList(chess);
  const majorsMinors = pieces.filter(p => p.type !== 'p' && p.type !== 'k').length;
  if (majorsMinors <= 6) return 'endgame';
  const backRank = color => pieces.filter(p => p.color === color && p.type !== 'p' && rankOf(p.square) === (color === 'w' ? 0 : 7)).length;
  if (majorsMinors <= 10 || backRank('w') < 4 || backRank('b') < 4 || ply >= 36) return 'middlegame';
  return 'opening';
}

const kingSquare = (chess, color) => pieceList(chess).find(p => p.type === 'k' && p.color === color)?.square;
const distance = (a, b) => Math.max(Math.abs(fileOf(a) - fileOf(b)), Math.abs(rankOf(a) - rankOf(b)));

/** Own pawns directly in front of the king (two ranks, three files). */
function kingShield(chess, color) {
  const k = kingSquare(chess, color);
  if (!k) return 0;
  const dir = color === 'w' ? 1 : -1;
  let n = 0;
  for (let df = -1; df <= 1; df++) for (let dr = 1; dr <= 2; dr++) {
    const f = fileOf(k) + df, r = rankOf(k) + dr * dir;
    if (f < 0 || f > 7 || r < 0 || r > 7) continue;
    const p = chess.get(sq(f, r));
    if (p && p.type === 'p' && p.color === color) n++;
  }
  return n;
}

function zoneAttackers(chess, color) {
  const k = kingSquare(chess, other(color));
  if (!k) return 0;
  const seen = new Set();
  for (let df = -1; df <= 1; df++) for (let dr = -1; dr <= 1; dr++) {
    const f = fileOf(k) + df, r = rankOf(k) + dr;
    if (f < 0 || f > 7 || r < 0 || r > 7) continue;
    for (const a of chess.attackers(sq(f, r), color)) if (chess.get(a)?.type !== 'p' && chess.get(a)?.type !== 'k') seen.add(a);
  }
  return seen.size;
}

/** The situation the mover is in. Used to keep behaviour conditional instead of one fixed style. */
export function positionContext(chess, ply = 0) {
  const me = chess.turn(), them = other(me);
  const phase = phaseOf(chess, ply);
  const diff = material(chess, me) - material(chess, them);
  const pawns = pieceList(chess).filter(p => p.type === 'p');
  let locked = 0;
  for (const p of pawns) if (p.color === 'w') { const ahead = chess.get(p.square[0] + (rankOf(p.square) + 2)); if (ahead?.type === 'p' && ahead.color === 'b') locked++; }
  let openFiles = 0;
  for (let f = 0; f < 8; f++) if (!pawns.some(p => fileOf(p.square) === f)) openFiles++;
  const openness = locked >= 3 ? 'closed' : (openFiles >= 2 || pawns.length <= 10) ? 'open' : 'semi';
  const myKing = kingSquare(chess, me), theirKing = kingSquare(chess, them);
  const wing = s => (!s ? 'none' : fileOf(s) <= 2 ? 'queen' : fileOf(s) >= 5 ? 'king' : 'center');
  // plain move list: counting moves and captures needs no move details (much faster than verbose)
  const moves = chess.moves();
  const myExposed = phase !== 'endgame' && (kingShield(chess, me) <= 1 || zoneAttackers(chess, them) >= 2);
  const theirExposed = phase !== 'endgame' && (kingShield(chess, them) <= 1 || zoneAttackers(chess, me) >= 2);
  const pressure = zoneAttackers(chess, me);
  return {
    phase, ply,
    material: diff,
    materialState: diff >= 2 ? 'ahead' : diff <= -2 ? 'behind' : 'equal',
    openness,
    inCheck: chess.inCheck(),
    myKingExposed: myExposed,
    theirKingExposed: theirExposed,
    oppositeCastling: wing(myKing) !== 'center' && wing(theirKing) !== 'center' && wing(myKing) !== wing(theirKing),
    attacking: pressure >= 2 || theirExposed,
    legal: moves.length,
    captures: moves.filter(m => m.includes('x')).length,
  };
}

/** Squares a piece on `from` attacks along its lines, stopping at the first piece. */
function rays(type) {
  if (type === 'b') return [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  if (type === 'r') return [[1, 0], [-1, 0], [0, 1], [0, -1]];
  if (type === 'q') return [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
  return [];
}

function createsPin(chess, square, piece) {
  for (const [df, dr] of rays(piece.type)) {
    let f = fileOf(square) + df, r = rankOf(square) + dr, first = null;
    while (f >= 0 && f < 8 && r >= 0 && r < 8) {
      const p = chess.get(sq(f, r));
      if (p) {
        if (p.color === piece.color) break;
        if (!first) first = p;
        else { if (first.type !== 'p' && (p.type === 'k' || (VALUE[p.type] >= 5 && VALUE[p.type] > VALUE[first.type]))) return p.type === 'k' ? 'absolute' : 'relative'; break; }
      }
      f += df; r += dr;
    }
  }
  return null;
}

function cheapestAttacker(chess, square, color) {
  let best = null;
  for (const a of chess.attackers(square, color)) {
    const v = chess.get(a)?.type === 'k' ? 100 : VALUE[chess.get(a)?.type];
    if (best === null || v < best) best = v;
  }
  return best;
}

/**
 * Facts about one legal move in a position: what kind of move it is and which tactical motifs it
 * creates. `previous` is the opponent's last move (for the in-between-move approximation).
 */
export function moveFacts(chess, move, previous = null, ply = 0) {
  const me = chess.turn(), them = other(me);
  const moved = VALUE[move.piece], captured = move.captured ? VALUE[move.captured] : 0;
  const theirKingBefore = kingSquare(chess, them);
  const phase = phaseOf(chess, ply);
  // attackers of enemy pieces before the move, to spot discovered attacks
  const targetsBefore = new Map();
  for (const p of pieceList(chess)) if (p.color === them && (p.type === 'k' || VALUE[p.type] >= 3)) targetsBefore.set(p.square, new Set(chess.attackers(p.square, me)));
  const recaptureAvailable = previous?.captured && chess.attackers(previous.to, me).length > 0;

  chess.move(move);
  const motifs = [];
  const check = chess.inCheck();
  const mate = chess.isCheckmate();
  // static exchange on the destination square
  const enemyMin = cheapestAttacker(chess, move.to, them);
  const defended = chess.attackers(move.to, me).length > 0;
  let net = captured;
  if (enemyMin !== null && !(enemyMin === 100 && defended)) {
    if (!defended) net = captured - (move.promotion ? VALUE[move.promotion] : moved);
    else net = captured - Math.max(0, moved - enemyMin);
  }
  const sacrifice = !mate && net <= -1 && move.piece !== 'k';
  // forks: the moved piece hits two targets worth more than it, undefended, or the king
  if (move.piece !== 'k') {
    let targets = 0;
    for (const p of pieceList(chess)) {
      if (p.color !== them || !chess.attackers(p.square, me).includes(move.to)) continue;
      if (p.type === 'k' || VALUE[p.type] > moved || chess.attackers(p.square, them).length === 0) targets++;
    }
    if (targets >= 2) motifs.push(move.piece === 'n' ? 'knight_fork' : 'fork');
  }
  const pin = rays(move.piece).length ? createsPin(chess, move.to, { type: move.piece, color: me }) : null;
  if (pin) motifs.push('pin');
  for (const [square, before] of targetsBefore) {
    if (chess.get(square)?.color !== them) continue;
    const now = chess.attackers(square, me).filter(a => a !== move.to && !before.has(a));
    if (now.length) { motifs.push(chess.get(square).type === 'k' ? 'discovered_check' : 'discovered_attack'); break; }
  }
  const backRank = me === 'w' ? '8' : '1';
  if (move.piece === 'b' && move.captured && move.to === (me === 'w' ? 'h7' : 'h2') && check) motifs.push('greek_gift');
  if (move.captured && move.piece !== 'p' && move.to === (me === 'w' ? 'f7' : 'f2') && (check || sacrifice)) motifs.push('f7_strike');
  if ((move.piece === 'r' || move.piece === 'q') && move.to[1] === backRank && check) motifs.push('back_rank');
  if (move.piece === 'r' && move.captured && captured <= 3 && net <= -1) motifs.push('exchange_sac');
  if (sacrifice && move.piece !== 'p' && moved >= 3) motifs.push('piece_sac');
  if (move.piece === 'p' && phase !== 'endgame') {
    const dir = me === 'w' ? 1 : -1;
    const hitsPawn = [-1, 1].some(df => { const f = fileOf(move.to) + df, r = rankOf(move.to) + dir; return f >= 0 && f < 8 && r >= 0 && r < 8 && chess.get(sq(f, r))?.type === 'p' && chess.get(sq(f, r))?.color === them; });
    if (hitsPawn || move.captured === 'p') motifs.push('pawn_break');
    const advanced = me === 'w' ? rankOf(move.to) >= 3 : rankOf(move.to) <= 4;
    if (theirKingBefore && advanced && Math.abs(fileOf(move.to) - fileOf(theirKingBefore)) <= 1 && fileOf(theirKingBefore) !== 4 && fileOf(theirKingBefore) !== 3) motifs.push('pawn_storm');
  }
  if (recaptureAvailable && move.to !== previous.to && (check || move.captured)) motifs.push('zwischenzug');
  const theirKing = kingSquare(chess, them);
  chess.undo();

  const fromRank = me === 'w' ? rankOf(move.from) : 7 - rankOf(move.from);
  const toRank = me === 'w' ? rankOf(move.to) : 7 - rankOf(move.to);
  return {
    capture: Boolean(move.captured),
    check, mate,
    castle: move.flags.includes('k') || move.flags.includes('q'),
    pawn: move.piece === 'p',
    king: move.piece === 'k' && !(move.flags.includes('k') || move.flags.includes('q')),
    queen: move.piece === 'q',
    promotion: Boolean(move.promotion),
    development: phase === 'opening' && (move.piece === 'n' || move.piece === 'b') && fromRank === 0,
    retreat: move.piece !== 'p' && toRank < fromRank,
    toward: Boolean(theirKing) && move.piece !== 'k' && distance(move.to, theirKing) < distance(move.from, theirKing) && distance(move.to, theirKing) <= 3,
    trade: Boolean(move.captured) && captured === moved && move.piece !== 'p' && enemyMin !== null,
    recapture: Boolean(move.captured && previous?.captured && previous.to === move.to),
    net,
    sacrifice,
    motifs,
  };
}

/** Legal moves of a position with chess.js move objects, keyed by UCI. */
export function legalMoves(fen) {
  const chess = new Chess(fen);
  return { chess, moves: chess.moves({ verbose: true }) };
}

export const uciOf = m => m.from + m.to + (m.promotion || '');
