/*
 * PGN handling for bot sources: split multi-game files, read headers, normalize every game to one
 * internal shape, and replay it into decisions (the position before each of the player's moves).
 */
import { Chess } from 'chess.js';

export function splitPgn(text) {
  return String(text || '').replace(/\r\n?/g, '\n').split(/\n\s*\n(?=\s*\[Event\s)/).map(s => s.trim()).filter(s => s.startsWith('['));
}

export function pgnHeaders(pgn) {
  const headers = {};
  for (const m of String(pgn).matchAll(/^\s*\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/gm)) headers[m[1]] = m[2].replace(/\\"/g, '"');
  return headers;
}

/** Bullet / blitz / rapid / classical / daily from a PGN TimeControl, using the Lichess bounds. */
export function timeClassOf(timeControl, hint = '') {
  const known = ['bullet', 'blitz', 'rapid', 'classical', 'daily'];
  const h = String(hint || '').toLowerCase();
  if (h === 'correspondence') return 'daily';
  if (h === 'ultrabullet') return 'bullet';
  if (known.includes(h)) return h;
  const tc = String(timeControl || '');
  if (!tc || tc === '-' || tc.includes('/')) return 'daily';
  const [base, inc = '0'] = tc.split('+');
  const estimate = Number(base) + 40 * Number(inc);
  if (!Number.isFinite(estimate)) return 'daily';
  if (estimate < 179) return 'bullet';
  if (estimate < 479) return 'blitz';
  if (estimate < 1499) return 'rapid';
  return 'classical';
}

function playedAt(headers) {
  const date = (headers.UTCDate || headers.Date || '').replace(/\./g, '-');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const time = /^\d{2}:\d{2}:\d{2}$/.test(headers.UTCTime || '') ? headers.UTCTime : '00:00:00';
  const d = new Date(`${date}T${time}Z`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

const sameName = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

/** Names that appear in a PGN collection, most frequent first (to pick which player to model). */
export function playerNames(text) {
  const counts = new Map();
  for (const pgn of splitPgn(text)) {
    const h = pgnHeaders(pgn);
    for (const name of [h.White, h.Black]) if (name && name !== '?') counts.set(name, (counts.get(name) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([name, games]) => ({ name, games }));
}

/**
 * One normalized game, or { skip: reason }. Variants, custom start positions, games without the
 * player, and games with no moves are skipped rather than mixed in with standard chess.
 */
export function normalizeGame(pgn, username, { platform = 'pgn', externalId, timeClassHint } = {}) {
  const h = pgnHeaders(pgn);
  const variant = String(h.Variant || 'Standard').toLowerCase();
  if (variant !== 'standard' && variant !== 'chess') return { skip: 'variant' };
  if (h.SetUp === '1' || (h.FEN && h.FEN !== new Chess().fen())) return { skip: 'variant' };
  const color = sameName(h.White, username) ? 'w' : sameName(h.Black, username) ? 'b' : null;
  if (!color) return { skip: 'player' };
  const outcome = h.Result === '1/2-1/2' ? 'draw' : h.Result === '1-0' ? (color === 'w' ? 'win' : 'loss') : h.Result === '0-1' ? (color === 'b' ? 'win' : 'loss') : null;
  if (!outcome) return { skip: 'unfinished' };
  const rating = v => (/^\d{3,4}$/.test(v || '') ? Number(v) : null);
  const id = externalId || h.Link || h.Site || `${h.White}-${h.Black}-${h.UTCDate || h.Date}-${h.UTCTime || ''}-${pgn.length}`;
  return {
    platform,
    externalId: String(id).slice(0, 200),
    playedAt: playedAt(h),
    timeClass: timeClassOf(h.TimeControl, timeClassHint),
    playerColor: color,
    playerRating: rating(color === 'w' ? h.WhiteElo : h.BlackElo),
    opponentRating: rating(color === 'w' ? h.BlackElo : h.WhiteElo),
    result: outcome,
    pgn,
  };
}

const clockOf = comment => {
  const m = /\[%clk\s+(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)\]/.exec(comment || '');
  return m ? Math.round((Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000) : null;
};

/**
 * Replay a game. Returns every half-move with the position before it, plus the player's remaining
 * clock before their move when the PGN records clocks. Throws on an unreadable game.
 */
export function replayGame(pgn) {
  const chess = new Chess();
  chess.loadPgn(pgn, { strict: false });
  const comments = new Map(chess.getComments().map(c => [c.fen, c.comment]));
  const history = chess.history({ verbose: true });
  if (!history.length) throw new Error('The game has no moves.');
  const clocks = history.map(m => clockOf(comments.get(m.after)));
  return history.map((m, ply) => ({
    ply,
    before: m.before,
    san: m.san,
    uci: m.from + m.to + (m.promotion || ''),
    to: m.to,
    captured: m.captured || null,
    move: m, // the full move (chess.js verbose), for move facts without recomputing
    color: m.color,
    // clock shown after the player's previous move = time left when this move started
    clockMs: ply >= 2 ? clocks[ply - 2] : clocks[ply],
  }));
}
