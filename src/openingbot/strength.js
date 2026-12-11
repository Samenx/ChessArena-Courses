/*
 * Out of the book, the practice computer plays like a player of the chosen rating. Stockfish's own Elo
 * limit does not go below 1320, so the engine scores every legal move and the computer then decides,
 * move by move, what kind of move a player of that rating would make: the best move, a good one, an
 * inaccuracy, a mistake or a blunder, with the frequencies players of that rating have.
 *
 * It still plays like a person, not a random move generator:
 * - in the opening it plays the known opening moves players use, while they are sound;
 * - it reacts to the obvious (a mate, a recapture, a piece to save) almost always from 600 up;
 * - its mistakes are natural moves: it does not move a piece back where it just came from, shuffle
 *   one piece again and again, or walk its king for no reason;
 * - no move loses more than the rating's limit (an 800 player drops a piece, not the queen).
 */
import { Chess } from 'chess.js';
import { MATE_LOSS, qualify, severityOf } from '../botcore/model.js';
import { BANDS, KINDS, naturalness, profileFor, roll, sillyMove } from '../botcore/humanize.js';

const keyOf = fen => fen.split(' ').slice(0, 4).join(' ');

export const PRACTICE_MIN = 400;
export const PRACTICE_MAX = 2600;

/**
 * Search depth. Deep enough at every level that the moves it scores as good are good: a weak level
 * comes from choosing worse moves on purpose, never from not seeing a simple tactic.
 */
export function depthFor(rating) {
  if (rating < 1200) return 10;
  if (rating < 1800) return 12;
  if (rating < 2200) return 13;
  return 14;
}

/** Engine lines to compare: enough below master level that its rare mistakes are moves people play. */
export const linesFor = rating => (rating <= 400 ? 24 : rating < 1200 ? 16 : rating < 2200 ? 12 : 8);

/** The first moves out of the book: no mistakes beyond an inaccuracy (good moves only from 1000 up). */
export const EARLY_MOVES = 12;

export { KINDS, BANDS, profileFor, naturalness } from '../botcore/humanize.js';

/**
 * `lines` are engine lines best first: [{ move, cp }], cp for the side to move. `context` may give
 * the position (`fen`), the game's moves so far (`history`, uci) and `openings` (a lookup of known
 * opening positions by FEN key); `context.trace.path`, when given, is set to the rule that chose.
 * Returns the chosen line.
 */
export function pickAtStrength(lines, rating, random = Math.random, context = {}) {
  const usable = (lines || []).filter(l => l?.move);
  if (usable.length <= 1) return usable[0] || null;
  const { kinds, maxDrop, obviousMiss } = profileFor(rating);
  // How bad each move is, as if the position were level: a hanging piece is a hanging piece even when far ahead.
  const [q0, ...rest] = qualify(usable.map(l => ({ cp: l.cp })));
  const quality = [q0, ...rest];
  // Without the position every move counts as visible: the engine's ranking alone decides.
  let scored = usable.map((l, rank) => ({ line: l, rank, drop: severityOf(quality[rank]), natural: 1, theory: false, visible: !context.fen }));

  // What each move looks like on the board, when we know the position.
  if (context.fen) {
    let game = null;
    try { game = new Chess(context.fen); } catch { game = null; }
    if (game) {
      const color = game.turn();
      const moveNumber = Number(context.fen.split(' ')[5]) || 1;
      const history = context.history || [];
      // The side's own moves: every other move from the end, the last one being the opponent's.
      const own = history.filter((_, i) => (history.length - 1 - i) % 2 === 1);
      const byUci = new Map(game.moves({ verbose: true }).map(m => [m.from + m.to + (m.promotion || ''), m]));
      scored = scored.map(c => {
        const move = byUci.get(c.line.move);
        if (!move || move.color !== color) return c;
        let theory = false;
        if (context.openings && moveNumber <= 15) {
          game.move(move);
          theory = Boolean(context.openings[keyOf(game.fen())]);
          game.undo();
        }
        // A move anyone sees: a capture, a check, or moving a piece that is attacked.
        const visible = Boolean(move.captured) || /[+#]/.test(move.san) || game.isAttacked(move.from, color === 'w' ? 'b' : 'w');
        return { ...c, natural: naturalness(move, { moveNumber, own }), theory, visible };
      });
    }
  }

  // Beginners (400 or less) sometimes play a silly move.
  const silly = sillyMove(scored.map(c => ({ ...c, mated: c.line.cp <= MATE_LOSS })), rating, random);
  if (silly) {
    if (context.trace) context.trace.path = 'silly';
    return silly.line;
  }

  // The obvious: one to three sound moves and everything else far worse (mate, a recapture, a piece
  // to save). Players find one of them nearly always.
  const sound = scored.filter(c => c.drop <= 6);
  if (sound.length <= 3 && sound.some(c => c.visible) && scored.every(c => c.drop <= 6 || c.drop >= 20) && random() >= obviousMiss) {
    if (context.trace) context.trace.path = 'obvious';
    return sound[roll(sound.map(c => 1 / (1 + c.rank)), random)].line;
  }

  // The opening: players play the moves they know, as long as they are sound.
  const known = scored.filter(c => c.theory && c.drop <= 5 && c.natural > 0);
  if (known.length && random() < 0.95) {
    if (context.trace) context.trace.path = 'theory';
    return known[roll(known.map(c => 1 / (1 + c.rank)), random)].line;
  }

  scored = scored.filter(c => c.drop <= maxDrop);
  // What kind of move this one is; when the position has no natural move of that kind, the next better kind.
  const moveNo = context.fen ? Number(context.fen.split(' ')[5]) || 1 : 99;
  const maxKind = moveNo <= EARLY_MOVES ? (rating < 1000 ? 2 : 1) : 4;
  for (let kind = Math.min(roll(kinds, random), maxKind); kind >= 0; kind -= 1) {
    const [lo, hi] = BANDS[kind];
    const band = scored.filter(c => (kind === 0 ? c.drop <= hi : c.drop > lo && c.drop <= hi) && c.natural >= (kind === 0 ? 0.01 : 0.3));
    // Natural moves, and moves the engine ranks higher, are likelier: a winning position is still won.
    if (band.length) { if (context.trace) context.trace.path = KINDS[kind]; return band[roll(band.map(c => c.natural / (1 + c.rank / 3)), random)].line; }
  }
  return usable[0];
}

/** Author's range, made safe: whole steps of 50 inside PRACTICE_MIN..PRACTICE_MAX, min ≤ max. */
export function normalizePractice(input) {
  if (input === null) return null;
  if (!input || typeof input !== 'object') throw new Error('Practice settings must be an object.');
  const round = v => Math.round(Number(v) / 50) * 50;
  const min = round(input.minRating ?? 1000), max = round(input.maxRating ?? 1200);
  if (!Number.isFinite(min) || !Number.isFinite(max) || min < PRACTICE_MIN || max > PRACTICE_MAX)
    throw new Error(`The computer's strength must be between ${PRACTICE_MIN} and ${PRACTICE_MAX}.`);
  if (min > max) throw new Error('The lowest strength must not be above the highest.');
  const name = typeof input.name === 'string' ? input.name.replace(/\s+/g, ' ').trim() : '';
  if (name.length > 40) throw new Error("The bot's name must be at most 40 characters.");
  return { enabled: input.enabled === true, minRating: min, maxRating: max, ...(name ? { name } : {}) };
}

/** Levels the student can choose, in steps of 100 (or 50 for narrow ranges), always both ends. */
export function levelsIn(min, max) {
  const step = max - min <= 200 ? 50 : 100;
  const out = [];
  for (let r = min; r < max; r += step) out.push(r);
  out.push(max);
  return out;
}
