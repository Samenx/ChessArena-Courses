/**
 * Evaluate the Position: what strategic idea a quiet best move carries. Pure rules over chess.js, shared
 * by the position finder (server), the page and the tests.
 *
 * `classifyMove(fen, uci, { pv, threat })` names the idea (pawn break, outpost, open file, weak pawn, worst piece,
 * prophylaxis, king safety, space, restriction) with a confidence from 0 to 1, says whether the engine's
 * line keeps building the same idea (`lasts`), and gives the squares of the plan's route for the page's
 * background. `pv` is the engine's main line starting with this move; `threat` is the opponent's best
 * move if they could move twice (from a null-move search), when known.
 */
import { Chess } from 'chess.js';

export const THEMES = Object.freeze(['pawn_break', 'outpost', 'open_file', 'weak_pawn', 'worst_piece', 'prophylaxis', 'king_safety', 'space', 'restrict', 'improve']);

/** Names shown on the page (translated with t()). */
export const THEME_NAMES = Object.freeze({
  pawn_break: 'Pawn break',
  outpost: 'Outpost',
  open_file: 'Open file',
  weak_pawn: 'Attack a weakness',
  worst_piece: 'Improve the worst piece',
  prophylaxis: 'Prophylaxis',
  king_safety: 'King safety',
  space: 'Space',
  restrict: 'Restrict a piece',
  improve: 'Improve the position',
});

/** One sentence per idea; {move}, {square}, {file}, {piece} are filled in (translated with t()). */
export const THEME_SENTENCES = Object.freeze({
  pawn_break: '{move} breaks open the pawn chain at the right moment, so your pieces get lines to work on.',
  outpost: '{move} heads for {square}, a square no enemy pawn can ever attack. A piece there is a thorn for the whole game.',
  open_file: '{move} takes the {file}-file first, before the opponent can contest it.',
  weak_pawn: '{move} puts pressure on the weak pawn on {square}. No other pawn can protect it, so the opponent’s pieces must stand guard.',
  worst_piece: '{move} brings your least active piece back into the game. Improve your worst piece first.',
  prophylaxis: '{move} stops the opponent’s plan before it starts. Ask what they want, then prevent it.',
  king_safety: '{move} makes your king safe first, so the rest of your play has no weak spot behind it.',
  space: '{move} gains space and takes good squares away from the opponent’s pieces.',
  restrict: '{move} takes squares away from the opponent’s pieces, so they have no good moves left.',
  improve: '{move} quietly improves the position.',
});

export const PIECE_NAMES = Object.freeze({ p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' });

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const FILES = 'abcdefgh';
const fileOf = s => FILES.indexOf(s[0]);
const rankOf = s => Number(s[1]) - 1;
const sq = (f, r) => FILES[f] + (r + 1);
const other = c => (c === 'w' ? 'b' : 'w');
const inside = (f, r) => f >= 0 && f < 8 && r >= 0 && r < 8;
/** Ranks counted from the mover's side: 0 is their back rank. */
const relRank = (square, color) => (color === 'w' ? rankOf(square) : 7 - rankOf(square));

export const uciMove = uci => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

/** The position with `color` to move (en passant dropped), or null when chess.js refuses it. */
function withTurn(fen, color) {
  const parts = fen.split(' ');
  if (parts[1] === color) return new Chess(fen);
  parts[1] = color; parts[3] = '-';
  try { return new Chess(parts.join(' ')); } catch { return null; }
}

/** How many squares the piece on `square` can move to (as if its side were to move). */
export function mobility(fen, square) {
  const probe = new Chess(fen);
  const piece = probe.get(square);
  if (!piece) return 0;
  const chess = withTurn(fen, piece.color);
  if (!chess) return 0;
  try { return chess.moves({ square, verbose: true }).length; } catch { return 0; }
}

/** All the moves `color` would have, if it were their turn. */
export function sideMobility(fen, color) {
  const chess = withTurn(fen, color);
  if (!chess) return 0;
  try { return chess.moves().length; } catch { return 0; }
}

/** White's material minus Black's, in pawns. */
export function materialBalance(chess) {
  let total = 0;
  for (const row of chess.board()) for (const p of row) if (p) total += (p.color === 'w' ? 1 : -1) * VALUE[p.type];
  return total;
}

/**
 * The biggest change in material balance along a line, checked after each of the opponent's replies (a trade
 * that is still being completed is not counted). Over 1 pawn means the line wins material: tactics.
 */
export function materialSwing(fen, pv = [], plies = 8) {
  const chess = new Chess(fen);
  const start = materialBalance(chess);
  let worst = 0;
  for (let i = 0; i < Math.min(plies, pv.length); i++) {
    try { chess.move(uciMove(pv[i])); } catch { break; }
    if (i % 2 === 1 || i === Math.min(plies, pv.length) - 1) worst = Math.max(worst, Math.abs(materialBalance(chess) - start));
  }
  return worst;
}

/**
 * How much material the side to move ends up losing along a line, checked after each of the opponent's
 * replies. When the second-best move loses material, the best move only saved it: that is tactics.
 */
export function materialLoss(fen, pv = [], plies = 8) {
  const chess = new Chess(fen);
  const sign = chess.turn() === 'w' ? 1 : -1;
  const start = materialBalance(chess) * sign;
  let worst = 0;
  const n = Math.min(plies, pv.length);
  for (let i = 0; i < n; i++) {
    try { chess.move(uciMove(pv[i])); } catch { break; }
    if (i % 2 === 1 || i === n - 1) worst = Math.max(worst, start - materialBalance(chess) * sign);
  }
  return worst;
}

/** Can a pawn of `color` ever attack `square`? (A pawn on a neighbouring file, still behind it.) */
function pawnCanAttack(chess, square, color) {
  const f = fileOf(square), r = rankOf(square);
  for (const df of [-1, 1]) {
    const ff = f + df;
    if (ff < 0 || ff > 7) continue;
    for (let rr = 0; rr < 8; rr++) {
      const p = chess.get(sq(ff, rr));
      if (!p || p.type !== 'p' || p.color !== color) continue;
      // white pawns attack upwards: a white pawn below the square can still get there
      if (color === 'w' ? rr < r : rr > r) return true;
    }
  }
  return false;
}

function pawnProtected(chess, square, color) {
  const f = fileOf(square), r = rankOf(square) + (color === 'w' ? -1 : 1);
  return [-1, 1].some(df => inside(f + df, r) && chess.get(sq(f + df, r))?.type === 'p' && chess.get(sq(f + df, r))?.color === color);
}

/** An outpost for `color`: in the opponent's half, protected by an own pawn, and no enemy pawn can ever attack it. */
export function isOutpost(chess, square, color) {
  const rr = relRank(square, color);
  return rr >= 3 && rr <= 6 && pawnProtected(chess, square, color) && !pawnCanAttack(chess, square, other(color));
}

/**
 * A weak pawn of `color`: no pawn of its own protects it, and none ever can, because no pawn of its side
 * stands on a neighbouring file level with it or behind it (an isolated or a backward pawn).
 */
export function isWeakPawn(chess, square, color) {
  const p = chess.get(square);
  if (!p || p.type !== 'p' || p.color !== color || pawnProtected(chess, square, color)) return false;
  const f = fileOf(square), r = rankOf(square);
  for (const df of [-1, 1]) {
    if (f + df < 0 || f + df > 7) continue;
    for (let rr = 0; rr < 8; rr++) {
      const q = chess.get(sq(f + df, rr));
      if (q?.type === 'p' && q.color === color && (color === 'w' ? rr <= r : rr >= r)) return false;
    }
  }
  return true;
}

function pawnsOnFile(chess, file, color) {
  let n = 0;
  for (let r = 0; r < 8; r++) { const p = chess.get(sq(file, r)); if (p?.type === 'p' && p.color === color) n++; }
  return n;
}

const kingOf = (chess, color) => {
  for (const row of chess.board()) for (const p of row) if (p?.type === 'k' && p.color === color) return p.square;
  return null;
};

/** The own moves of a line after the first (plies 2, 4, 6…), played out: [{ move, before }]. */
function ownFollowUps(fen, pv) {
  const chess = new Chess(fen);
  const out = [];
  for (let i = 0; i < pv.length; i++) {
    let move;
    const before = chess.fen();
    try { move = chess.move(uciMove(pv[i])); } catch { break; }
    out.push({ i, move, before, after: chess.fen() });
  }
  return out;
}

/** The squares strictly between two squares on one line (rank, file or diagonal); [] otherwise. */
export function between(from, to) {
  const f1 = fileOf(from), r1 = rankOf(from), f2 = fileOf(to), r2 = rankOf(to);
  const df = Math.sign(f2 - f1), dr = Math.sign(r2 - r1);
  if (!(f1 === f2 || r1 === r2 || Math.abs(f2 - f1) === Math.abs(r2 - r1))) return [];
  const out = [];
  for (let f = f1 + df, r = r1 + dr; f !== f2 || r !== r2; f += df, r += dr) out.push(sq(f, r));
  return out;
}

/**
 * The idea of `uci` in `fen`: { theme, confidence, lasts, route, detail }.
 * `route` is a list of squares (the moving piece's path through the line) for the background drawing.
 */
export function classifyMove(fen, uci, { pv = [uci], threat = null } = {}) {
  const chess = new Chess(fen);
  const me = chess.turn(), them = other(me);
  let move;
  try { move = new Chess(fen).move(uciMove(uci)); } catch { return { theme: 'improve', confidence: 0, lasts: false, route: [], detail: {} }; }
  const line = pv[0] === uci ? pv : [uci];
  const played = ownFollowUps(fen, line);
  const after = new Chess(fen); after.move(uciMove(uci));
  const afterFen = after.fen();
  const mine = played.filter(p => p.i % 2 === 0);
  const theirs = played.filter(p => p.i % 2 === 1);
  // where the moved piece goes through the line (it may keep travelling)
  const route = [move.from, move.to];
  let at = move.to;
  for (const p of mine.slice(1)) if (p.move.from === at) { route.push(p.move.to); at = p.move.to; }
  const pieceTaken = theirs.some(p => p.move.to === at && p.move.captured);
  const detail = { square: move.to, file: move.to[0], piece: move.piece };
  const found = [];
  const add = (theme, confidence, lasts, extra = {}) => found.push({ theme, confidence, lasts, route, detail: { ...detail, ...extra } });

  // 1. pawn break: a pawn move that attacks an enemy pawn, or meets one head-on next to it
  if (move.piece === 'p' && !move.captured) {
    const dir = me === 'w' ? 1 : -1;
    const f = fileOf(move.to), r = rankOf(move.to);
    const hits = [-1, 1].some(df => inside(f + df, r + dir) && after.get(sq(f + df, r + dir))?.type === 'p' && after.get(sq(f + df, r + dir))?.color === them);
    if (hits) {
      // the break goes on: pawns are exchanged on it, or pieces come to the files it opens
      const near = p => Math.abs(fileOf(p.move.to) - f) <= 1;
      const lasts = played.slice(1).some(p => (p.move.captured && near(p)) || (p.i % 2 === 0 && ['r', 'q'].includes(p.move.piece) && near(p)));
      add('pawn_break', 0.9, lasts);
    }
  }

  // 2. outpost: a knight or bishop on a square no enemy pawn can attack, now or within the line
  if (move.piece === 'n' || move.piece === 'b') {
    const now = isOutpost(after, move.to, me);
    // a knight on its way: the line takes it to an outpost on its next move
    let target = now ? move.to : null;
    if (!target) {
      const nextOwn = mine[1];
      if (nextOwn && nextOwn.move.from === move.to && isOutpost(new Chess(nextOwn.after), nextOwn.move.to, me)) target = nextOwn.move.to;
    }
    if (target && !pieceTaken) add('outpost', now ? (move.piece === 'n' ? 0.9 : 0.8) : 0.8, true, { square: target });
  }

  // 3. open file: a rook to a file without own pawns, that it was not on before
  if (move.piece === 'r' && !move.captured && fileOf(move.from) !== fileOf(move.to)) {
    const f = fileOf(move.to);
    const own = pawnsOnFile(after, f, me), enemy = pawnsOnFile(after, f, them);
    if (own === 0) {
      // doubled on the file, or the rook gets further up it, within the line
      const lasts = mine.slice(1).some(p => ['r', 'q'].includes(p.move.piece) && fileOf(p.move.to) === f);
      add('open_file', enemy === 0 ? 0.85 : 0.75, lasts || !pieceTaken, { file: FILES[f] });
    }
  }

  // 3b. a weakness: a piece joins the pressure on an isolated or backward enemy pawn, and the line keeps it there
  if (['n', 'b', 'r', 'q'].includes(move.piece) && !move.captured) {
    const end = played.length ? new Chess(played[played.length - 1].after) : after;
    for (const row of after.board()) for (const p of row) {
      if (found.some(x => x.theme === 'weak_pawn') || p?.type !== 'p' || p.color !== them || !isWeakPawn(after, p.square, them)) continue;
      const before = chess.attackers(p.square, me).length;
      const now = after.attackers(p.square, me);
      if (now.length <= before || !now.includes(move.to)) continue;
      const fell = mine.some(m => m.move.to === p.square && m.move.captured);
      const lasts = fell || (end.get(p.square)?.type === 'p' && end.attackers(p.square, me).length >= now.length);
      add('weak_pawn', now.length >= 2 ? 0.8 : 0.72, lasts, { square: p.square });
    }
  }

  // 4. the worst piece: a minor piece or rook that could barely move, and now can
  if (['n', 'b', 'r'].includes(move.piece) && !move.captured) {
    const before = mobility(fen, move.from);
    const own = [];
    for (const row of chess.board()) for (const p of row) if (p && p.color === me && ['n', 'b', 'r', 'q'].includes(p.type)) own.push({ square: p.square, n: mobility(fen, p.square) });
    const lowest = Math.min(...own.map(p => p.n));
    const endFen = played.length ? played[played.length - 1].after : afterFen;
    const later = pieceTaken ? 0 : mobility(endFen, at);
    const gain = Math.max(mobility(afterFen, move.to), later) - before;
    if (before <= lowest + 1 && before <= 4 && gain >= 3) add('worst_piece', before <= 2 ? 0.8 : 0.75, !pieceTaken, { piece: move.piece });
  }

  // 5. prophylaxis: the opponent had a quiet plan (their move if they could play twice), and this move stops it.
  // Not prophylaxis: running away with an attacked piece, or meeting a capture or a check; that is defence.
  if (threat && threat !== uci) {
    const targetSq = threat.slice(2, 4);
    let planned = null;
    try { planned = withTurn(fen, them)?.move(uciMove(threat)) || null; } catch { planned = null; }
    const quiet = planned && (!planned.captured || planned.captured === 'p') && !planned.san.includes('+');
    if (quiet && move.from !== targetSq) {
      const theirTurn = withTurn(afterFen, them);
      let stillLegal = false;
      if (theirTurn) { try { stillLegal = Boolean(theirTurn.move(uciMove(threat))); } catch { stillLegal = false; } }
      const replies = theirs.map(p => p.move.from + p.move.to);
      const prevented = !stillLegal || !replies.includes(threat.slice(0, 4));
      // only real prevention: the move itself guards the square, stands on it, or blocks the way there
      const guards = after.attackers(targetSq, me).includes(move.to) || move.to === targetSq || between(threat.slice(0, 2), targetSq).includes(move.to);
      if (prevented && guards) add('prophylaxis', stillLegal ? 0.75 : 0.8, !replies.includes(threat.slice(0, 4)), { square: targetSq });
    }
  }

  // 6. king safety: castling, a king step to shelter, or a pawn that gives the king air
  {
    const castle = move.flags.includes('k') || move.flags.includes('q');
    const king = kingOf(chess, me);
    const luft = move.piece === 'p' && king && Math.abs(fileOf(move.from) - fileOf(king)) <= 1 && relRank(king, me) === 0 && relRank(move.to, me) === 2 && fileOf(king) >= 5;
    const step = move.piece === 'k' && !castle;
    const checked = theirs.some(p => p.move.san.includes('+'));
    if (castle) add('king_safety', 0.8, !checked);
    else if (step && relRank(move.to, me) <= 1) add('king_safety', 0.65, !checked);
    else if (luft) add('king_safety', 0.6, !checked);
  }

  // 7. space: a central or wing pawn moving into the opponent's half without contact
  if (move.piece === 'p' && !move.captured && !found.some(x => x.theme === 'pawn_break') && relRank(move.to, me) >= 3) {
    const lasts = !theirs.some(p => p.move.to === move.to && p.move.captured);
    add('space', relRank(move.to, me) >= 4 ? 0.7 : 0.65, lasts);
  }

  // 8. restriction: the opponent has clearly fewer moves, and still has after the line
  {
    const before = sideMobility(fen, them);
    const now = sideMobility(afterFen, them);
    const end = played.length > 1 ? sideMobility(played[played.length - 1].after, them) : now;
    if (before - now >= 6 && before - end >= 4) add('restrict', before - now >= 9 ? 0.75 : 0.65, true);
  }

  if (!found.length) return { theme: 'improve', confidence: 0.3, lasts: false, route, detail };
  // the strongest idea wins; on a tie, the order above (more specific first)
  found.sort((a, b) => b.confidence - a.confidence || THEMES.indexOf(a.theme) - THEMES.indexOf(b.theme));
  return found[0];
}

/** The sentence for a classified move, ready for t(): { text, params }. */
export function themeSentence(result, san) {
  const d = result.detail || {};
  return {
    text: THEME_SENTENCES[result.theme] || THEME_SENTENCES.improve,
    params: { move: san, square: d.square || '', file: d.file || '', piece: PIECE_NAMES[d.piece] || 'piece' },
  };
}
